import test from 'node:test'
import assert from 'node:assert/strict'
import { formatBrief } from './guard-facts.mjs'

const base = {
  cardPath: 'docs/sessions/a.md',
  cardText: 'Простыми словами: ок',
  cardErrors: [],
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
  assert.match(text, /«Простыми словами»: шагов 80, реплик 5, строк 2 \(нужно 2\) — ок/)
  assert.match(text, /## Заявки сессий/)
  assert.match(text, /## Карточка сессии/)
})

test('formatBrief: красные гейты и отсутствие журнала видны явно', () => {
  const text = formatBrief({ ...base, portal: { ok: false, out: 'страница не обновлена' }, blocks: null, blockCheck: null, cardErrors: ['больше 40 строк'] })
  assert.match(text, /portal-sync\): КРАСНЫЙ — страница не обновлена/)
  assert.match(text, /журнал сессии не найден/)
  assert.match(text, /ошибок 1/)
})
