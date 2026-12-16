import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseDoc, parseMap, checkMap, queryMap, keywords, mergeRows, render, emptyMap, norm,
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

test('parseDoc: тема из раздела «Зачем», метаданные пропущены', () => {
  const parsed = parseDoc(doc)
  assert.equal(parsed.title, 'Мост Telegram')
  assert.match(parsed.theme, /доступ к серверному агенту/)
  assert.deepEqual(parsed.sections, ['Зачем', 'Схема'])
})

test('parseDoc: front-matter скиллов не попадает в тему', () => {
  const skill = '---\nname: spiral\ndescription: Стражи сессии\n---\n\n# Стражи\n\nЛогик, Навигатор, Методист проверяют сессию.\n'
  const parsed = parseDoc(skill)
  assert.equal(parsed.title, 'Стражи')
  assert.ok(!parsed.theme.includes('name:'), 'тема не должна начинаться с YAML')
})

test('norm: стоп-слова, короткие и числа выброшены, усечение — по флагу', () => {
  assert.deepEqual(norm('как работает мост 2026'), ['работает', 'мост'])
  assert.deepEqual(norm('экономия токенов', { truncate: true }), ['эконом', 'токен'])
})

test('keywords: частые в документе слова, редкие в корпусе', () => {
  const text = 'restic restic restic бэкап бэкап общее слово'
  const df = new Map([['restic', 2], ['бэкап', 4], ['общее', 90]])
  assert.deepEqual(keywords(text, df, 100, { max: 2 }), ['restic', 'бэкап'])
})

test('parseMap: четыре колонки не склеиваются', () => {
  const map = emptyMap([{ file: 'docs/a.md', theme: 'Тема А | с чертой', keywords: ['a1', 'a2'], sections: ['Раздел'] }])
  const rows = parseMap(map)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].file, 'docs/a.md')
  assert.equal(rows[0].keywords, 'a1, a2')
  assert.equal(rows[0].sections, 'Раздел')
  assert.match(render([{ file: 'docs/a.md', theme: 'Тема | с чертой', keywords: [], sections: [] }]), /Тема · с чертой/)
})

test('mergeRows: вычитанная строка переживает пересборку, новый документ добавляется', () => {
  const existing = [{ file: 'docs/a.md', theme: 'Мой вопрос руками', keywords: 'a', sections: 'S' }]
  const fresh = [
    { file: 'docs/a.md', theme: 'Черновик из документа', keywords: ['x'], sections: ['Y'] },
    { file: 'docs/b.md', theme: 'Черновик Б', keywords: ['z'], sections: [] },
  ]
  const merged = mergeRows(existing, fresh)
  assert.equal(merged[0].theme, 'Мой вопрос руками')
  assert.deepEqual(merged[0].sections, ['Y'])
  assert.equal(merged[1].theme, 'Черновик Б')
})

test('checkMap: ловит документ без строки и строку без документа', () => {
  const map = emptyMap([{ file: 'docs/a.md', theme: 'А', keywords: [], sections: [] }])
  assert.equal(checkMap('/repo', map, ['docs/a.md']).ok, true)

  const missing = checkMap('/repo', map, ['docs/a.md', 'docs/b.md'])
  assert.match(missing.problems.join('\n'), /docs\/b\.md/)

  const extra = checkMap('/repo', map, [])
  assert.match(extra.problems.join('\n'), /строка без документа/)
})

test('checkMap: ловит устаревшие разделы документа', () => {
  const root = mkdtempSync(join(tmpdir(), 'kmap-'))
  try {
    mkdirSync(join(root, 'docs'))
    writeFileSync(join(root, 'docs/a.md'), '# А\n\n## Зачем\n\nТекст.\n\n## Новый раздел\n\nТекст.\n')
    const stale = emptyMap([{ file: 'docs/a.md', theme: 'А', keywords: [], sections: ['Зачем', 'Старый'] }])
    const res = checkMap(root, stale, ['docs/a.md'])
    assert.equal(res.ok, false)
    assert.match(res.problems.join('\n'), /устаревшие разделы: docs\/a\.md/)
    const fresh = emptyMap([{ file: 'docs/a.md', theme: 'А', keywords: [], sections: ['Зачем', 'Новый раздел'] }])
    assert.equal(checkMap(root, fresh, ['docs/a.md']).ok, true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('queryMap: редкое слово важнее общего, имя файла тоже вес', () => {
  const rows = [
    { file: 'docs/plan.md', theme: 'План работ', keywords: 'план, работы', sections: '' },
    { file: 'docs/restic.md', theme: 'План бэкапов', keywords: 'restic, архив', sections: '' },
  ]
  assert.equal(queryMap(rows, 'restic', 1)[0].file, 'docs/restic.md')
  assert.equal(queryMap(rows, 'план работ', 1)[0].file, 'docs/plan.md')
})
