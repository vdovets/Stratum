import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseDoc, parseMap, checkMap, queryMap, keywords, render, emptyMap,
} from './knowledge-map.mjs'

const doc = `# Мост Telegram

- Обновлено: 2026-12-01
> Дата: 2026-12-01

## Зачем

Дать доступ к серверному агенту из Telegram: быстрые вопросы в личке
и проектные линии в группе.

## Схема

Тут схема.
`

test('parseDoc: тема берётся из раздела «Зачем», а не из метаданных', () => {
  const parsed = parseDoc(doc)
  assert.equal(parsed.title, 'Мост Telegram')
  assert.match(parsed.theme, /доступ к серверному агенту/)
  assert.deepEqual(parsed.sections, ['Зачем', 'Схема'])
})

test('parseDoc: без абзацев тема — заголовок', () => {
  assert.equal(parseDoc('# Только заголовок\n').theme, 'Только заголовок')
})

test('keywords: частые в документе слова, редкие в корпусе', () => {
  const text = 'restic restic restic бэкап бэкап общее слово'
  const df = new Map([['restic', 2], ['бэкап', 4], ['общее', 90]])
  const out = keywords(text, df, 100, { max: 2 })
  assert.deepEqual(out, ['restic', 'бэкап'])
})

test('parseMap: четыре колонки не склеиваются (регрессия на жадный разбор)', () => {
  const map = emptyMap([
    { file: 'docs/a.md', theme: 'Тема А | с чертой', keywords: ['a1', 'a2'], sections: ['Раздел'] },
  ])
  const rows = parseMap(map)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].file, 'docs/a.md')
  assert.equal(rows[0].keywords, 'a1, a2')
  assert.equal(rows[0].sections, 'Раздел')
  assert.match(render([{ file: 'docs/a.md', theme: 'Тема | с чертой', keywords: [], sections: [] }]), /Тема · с чертой/)
})

test('checkMap: ловит документ без строки и строку без документа', () => {
  const map = emptyMap([{ file: 'docs/a.md', theme: 'А', keywords: [], sections: [] }])
  const ok = checkMap('/repo', map, ['docs/a.md'])
  assert.equal(ok.ok, true)

  const missing = checkMap('/repo', map, ['docs/a.md', 'docs/b.md'])
  assert.equal(missing.ok, false)
  assert.match(missing.problems.join('\n'), /docs\/b\.md/)

  const extra = checkMap('/repo', map, [])
  assert.equal(extra.ok, false)
  assert.match(extra.problems.join('\n'), /строка без документа/)
})

test('queryMap: редкое слово важнее общего', () => {
  const rows = [
    { file: 'docs/plan.md', question: 'План работ', keywords: 'план, работы', sections: '' },
    { file: 'docs/restic.md', question: 'План бэкапов', keywords: 'restic, архив', sections: '' },
  ]
  assert.equal(queryMap(rows, 'restic', 1)[0].file, 'docs/restic.md')
  assert.equal(queryMap(rows, 'план работ', 1)[0].file, 'docs/plan.md')
})
