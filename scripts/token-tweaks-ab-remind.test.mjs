import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReminder } from './token-tweaks-ab-remind.mjs'

test('A/B reminder: not enough long sessions', () => {
  const text = buildReminder({ before: { sessions: 2, requests: 4 }, after: { sessions: 5, requests: 20, longSessions: 1 } }, { minLong: 10, afterIso: '2026-12-16T13:00:00Z' })
  assert.match(text, /набрано 1 длинных сессий из 10/)
  assert.match(text, /Напоминание без действий/)
})

test('A/B reminder: enough long sessions', () => {
  const text = buildReminder({ before: { sessions: 2, requests: 4 }, after: { sessions: 12, requests: 120, longSessions: 10 } }, { minLong: 10, afterIso: 'x' })
  assert.match(text, /данных достаточно/)
  assert.match(text, /token-tweaks-ab\.mjs --days 14/)
})
