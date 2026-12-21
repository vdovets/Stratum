import test from 'node:test'
import assert from 'node:assert/strict'
import { detectStuck } from '../scripts/session-watchdog.mjs'

const NOW = 1_798_000_000_000

test('detectStuck: running дольше порога → алерт', () => {
  const alerts = detectStuck(
    [{ sessionId: 'a', running: true, updatedAt: NOW - 61 * 60000, title: 'завис' }],
    NOW,
    30,
    'me',
  )
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].id, 'a')
  assert.equal(alerts[0].ageMin, 61)
})

test('detectStuck: свежий ход — не алерт', () => {
  const alerts = detectStuck(
    [{ sessionId: 'a', running: true, updatedAt: NOW - 5 * 60000, title: 'работает' }],
    NOW,
    30,
    'me',
  )
  assert.equal(alerts.length, 0)
})

test('detectStuck: не-running — не алерт (сессия просто стоит)', () => {
  const alerts = detectStuck(
    [{ sessionId: 'a', running: false, updatedAt: NOW - 120 * 60000, title: 'стоит' }],
    NOW,
    30,
    'me',
  )
  assert.equal(alerts.length, 0)
})

test('detectStuck: своя сессия исключается', () => {
  const alerts = detectStuck(
    [{ sessionId: 'me', running: true, updatedAt: NOW - 999 * 60000, title: 'я сам' }],
    NOW,
    30,
    'me',
  )
  assert.equal(alerts.length, 0)
})

test('detectStuck: без данных — пусто, не падает', () => {
  assert.deepEqual(detectStuck(null, NOW, 30, 'me'), [])
})
