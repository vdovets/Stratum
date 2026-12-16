import test from 'node:test'
import assert from 'node:assert/strict'
import { formatBrief, factsDiffStat, linksCount } from './guard-facts.mjs'

const base = {
  cardPath: 'docs/sessions/a.md',
  cardText: 'Простыми словами: ок',
  cardErrors: [],
  planPortal: true,
  portal: { ok: true, out: '' },
  links: { ok: true, out: '' },
  claims: 'заявок нет',
  blocks: { steps: 80, replies: 5, blocks: 2 },
  blockCheck: { ok: true, need: 2, steps: 80, blocks: 2 },
  diffStat: '1 file changed',
  status: '',
  base: 'origin/main',
}

test('formatBrief: собирает автопроверки, заявки, дифф и карточку', () => {
  const text = formatBrief(base)
  assert.match(text, /portal-sync\): зелёный/)
  assert.match(text, /links-check\): зелёные/)
  assert.match(text, /пункт «Портал» в плане: есть/)
  assert.match(text, /«Простыми словами»: шагов 80, реплик 5, строк 2 \(нужно 2\) — ок/)
  assert.match(text, /## Заявки сессий/)
  assert.match(text, /## Карточка сессии/)
})

test('formatBrief: красные гейты, отсутствие журнала и пункта Портал видны явно', () => {
  const text = formatBrief({ ...base, portal: { ok: false, out: 'страница не обновлена' }, blocks: null, blockCheck: null, cardErrors: ['больше 40 строк'], planPortal: false })
  assert.match(text, /пункт «Портал» в плане: НЕТ/)
  assert.match(text, /portal-sync\): КРАСНЫЙ — страница не обновлена/)
  assert.match(text, /журнал сессии не найден/)
  assert.match(text, /ошибок 1/)
})

test('factsDiffStat: рабочее дерево, untracked и коммиты ветки; без чужого HEAD~1', () => {
  const calls = []
  const git = (args) => {
    calls.push(args.join(' '))
    if (args.includes('origin/main...HEAD')) return 'docs/a.md | 2 +-'
    if (args[0] === 'diff' && args[2] === 'HEAD') return ' docs/b.md | 1 +'
    if (args.includes('--others')) return 'docs/new.md'
    return ''
  }
  const out = factsDiffStat(git, 'origin/main')
  assert.match(out, /docs\/a\.md/)
  assert.match(out, /рабочее дерево:/)
  assert.match(out, /docs\/b\.md/)
  assert.match(out, /untracked:/)
  assert.match(out, /docs\/new\.md/)
  assert.ok(!calls.some((call) => call.includes('HEAD~1')))
  assert.equal(factsDiffStat(() => '', 'origin/main'), '')
})

test('formatBrief: показывает счёт файлов из links-check', () => {
  const text = formatBrief({ ...base, links: { ok: true, out: 'ссылки: чисто (855 файлов)' } })
  assert.match(text, /links-check\): зелёные \(855 файлов\)/)
  assert.equal(linksCount('ссылки: чисто (855 файлов)'), '855 файлов')
  assert.equal(linksCount(''), null)
})
