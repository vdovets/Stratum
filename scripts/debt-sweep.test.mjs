import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLedger, selectNew, backlogRow, mergeBacklog, normalizeText, mskDate } from './debt-sweep.mjs'

const ledger = [
  '# Очередь',
  '- [ ] P2. 2026-12-16: убрать GEMINI_API_KEY из Portainer — env контейнера dsh',
  '- [x] P2. 2026-12-15: уже закрыто — где-то',
  '- [ ] P1. 2026-12-16: горит задача — docs/backlog.md',
  '- [ ] P2. 2026-12-16: убрать GEMINI_API_KEY из Portainer — env контейнера dsh',
  '- [ ] P3. без даты: мелочь — где видно',
].join('\n')

test('parseLedger: открытые, приоритет, дата, дубли как есть', () => {
  const items = parseLedger(ledger)
  assert.equal(items.length, 4)
  assert.deepEqual(items.map((x) => x.priority), ['P2', 'P1', 'P2', 'P3'])
  assert.equal(items[3].date, '')
  assert.equal(items[1].text, 'горит задача — docs/backlog.md')
})

test('selectNew: дедуп, state, существующий бэклог; сортировка P0→P3', () => {
  const items = parseLedger(ledger)
  const moved = { [items[0].key]: '2026-12-16' }
  const fresh = selectNew(items, moved, '')
  assert.deepEqual(fresh.map((x) => x.priority), ['P1', 'P3'])
  const fresh2 = selectNew(items, {}, '# Бэклог\n- **P1.** горит задача — docs/backlog.md')
  assert.equal(fresh2.length, 2)
  assert.ok(fresh2.every((x) => x.priority !== 'P1'))
})

test('normalizeText: регистр, даты и пунктуация', () => {
  assert.equal(normalizeText('  **P2** 2026-12-16: Убрать `ключ` — где  '), 'p2 : убрать ключ - где')
})

test('backlogRow: формат строки', () => {
  const row = backlogRow({ priority: 'P2', text: 'сделать', date: '2026-12-16' }, '2026-12-16')
  assert.equal(row, '- **P2.** сделать (2026-12-16, регламент)')
  assert.equal(backlogRow({ priority: 'P3', text: 'x', date: '' }, '2026-12-17'), '- **P3.** x (2026-12-17, регламент)')
})

test('mergeBacklog: новый раздел в конце; существующий — новые сверху', () => {
  const a = mergeBacklog('# Бэклог\nстарое\n', ['- **P1.** новое'])
  assert.ok(a.changed)
  assert.match(a.text, /старое\n\n## Из регламента\n\n- \*\*P1\.\*\* новое\n/)
  const b = mergeBacklog('# Бэклог\n\n## Из регламента\n\n- старый\n\n## Другое\nx\n', ['- **P1.** новое'])
  assert.match(b.text, /## Из регламента\n\n- \*\*P1\.\*\* новое\n\n- старый\n\n## Другое/)
})

test('mergeBacklog: пустой список — без изменений', () => {
  assert.equal(mergeBacklog('x', []).changed, false)
})

test('mskDate: дата по Москве', () => {
  assert.equal(mskDate(new Date('2026-12-15T22:30:00Z')), '2026-12-16')
})

test('parseLedger: закрытие ссылкой (строка N / N/M) убирает долг из открытых', () => {
  const text = [
    '- [ ] P1. 2026-12-15: один — где-то',
    '- [ ] P1. 2026-12-15: два — где-то',
    '- [ ] P2. 2026-12-16: три — где-то',
    '- [ ] P2. 2026-12-16: четыре — где-то',
    '- [x] P1. 2026-12-18 (1/2): ЗАКРЫТО — PR #1',
    '- [x] P2. 2026-12-19: четыре ЗАКРЫТО (строка 4)',
    '- [x] P2. 2026-12-19: строка 3 дополнена фактом (не закрытие)',
    '- [x] P2. 2026-12-19: граница доверия — строка 3 (P2)',
  ].join('\n')
  const items = parseLedger(text)
  assert.deepEqual(items.map((x) => x.text), ['три — где-то'])
})
