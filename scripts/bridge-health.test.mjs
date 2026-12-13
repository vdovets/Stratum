/**
 * @file scripts/bridge-health.test.mjs
 * @role Сводка /health моста: поля, отсутствие visibility, пустой notifications.
 * @uses scripts/bridge-health.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { parseHealth } from './bridge-health.mjs'

test('полный ответ: версия, ходы, видимость, счётчики', () => {
  const summary = parseHealth(JSON.stringify({
    ok: true, version: '1.29.3', uptimeSec: 42, active: 2, queued: 1,
    visibility: { visible: true, secondsAgo: 3, windowSec: 90 },
    notifications: { delivered: 7, skippedVisible: 4 },
  }))
  assert.deepEqual(summary, {
    version: '1.29.3', uptimeSec: 42, active: 2, queued: 1,
    visible: true, visibleSecondsAgo: 3, skippedVisible: 4, delivered: 7,
  })
})

test('старый мост без visibility: поля нет — не падаем', () => {
  const summary = parseHealth(JSON.stringify({ ok: true, version: '1.23.2' }))
  assert.equal(summary.visible, false)
  assert.equal(summary.visibleSecondsAgo, null)
  assert.equal(summary.skippedVisible, 0)
})

test('битый ответ — исключение, а не «чисто»', () => {
  assert.throws(() => parseHealth('не json'))
})
