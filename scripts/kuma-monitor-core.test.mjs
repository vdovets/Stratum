#!/usr/bin/env node
/**
 * @file scripts/kuma-monitor-core.test.mjs
 * @role Тесты правки карточки монитора Kuma без сети: только поля, которые
 *       попросили, и resendInterval как целое ≥ 0.
 *
 *   node --test scripts/kuma-monitor-core.test.mjs
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { applyMonitorEdits, parseResend } from './lib/kuma-monitor-core.mjs'

const MONITOR = {
  id: 14,
  name: 'Бэкап restic',
  type: 'push',
  interval: 93600,
  maxretries: 3,
  resendInterval: 0,
  notificationIDList: { 2: true },
  pushToken: 'abc',
}

test('resend меняет только resendInterval и не трогает остальное', () => {
  const { next, changed } = applyMonitorEdits(MONITOR, { resend: 1 })
  assert.deepEqual(changed, ['resendInterval'])
  assert.equal(next.resendInterval, 1)
  assert.equal(next.maxretries, 3)
  assert.deepEqual(next.notificationIDList, { 2: true })
  assert.equal(next.pushToken, 'abc')
})

test('исходная карточка не мутируется', () => {
  applyMonitorEdits(MONITOR, { resend: 2, name: 'Бэкап' })
  assert.equal(MONITOR.resendInterval, 0)
  assert.equal(MONITOR.name, 'Бэкап restic')
})

test('resend 0 — это выключить, а не «не менять»', () => {
  const { next, changed } = applyMonitorEdits({ ...MONITOR, resendInterval: 5 }, { resend: 0 })
  assert.deepEqual(changed, ['resendInterval'])
  assert.equal(next.resendInterval, 0)
})

test('пустой набор правок — ошибка, а не молчаливая запись', () => {
  assert.throws(() => applyMonitorEdits(MONITOR, {}), /нечего менять/)
  assert.throws(() => applyMonitorEdits(MONITOR, { name: '' }), /нечего менять/)
})

test('resend принимает только целое 0…10000', () => {
  assert.equal(parseResend('7'), 7)
  assert.equal(parseResend(null), null)
  for (const bad of ['-1', '1.5', 'abc', '10001']) {
    assert.throws(() => parseResend(bad), /--resend/)
  }
})

test('url и name меняются вместе с resend', () => {
  const { next, changed } = applyMonitorEdits(MONITOR, { name: 'N', url: 'https://x', resend: 3 })
  assert.deepEqual(changed.sort(), ['name', 'resendInterval', 'url'])
  assert.equal(next.url, 'https://x')
  assert.equal(next.name, 'N')
})

test('interval: секунды проверки, не меньше минуты', () => {
  const { next, changed } = applyMonitorEdits(MONITOR, { interval: 93600 })
  assert.deepEqual(changed, ['interval'])
  assert.equal(next.interval, 93600)
  assert.equal(next.resendInterval, 0, 'resend не трогаем')
  assert.throws(() => applyMonitorEdits(MONITOR, { interval: 30 }), /--interval/)
  assert.throws(() => applyMonitorEdits(MONITOR, { interval: '1.5' }), /--interval/)
})
