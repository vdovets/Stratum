/**
 * @file test/health.test.js
 * @role Тест payload /health: монитор Kuma не должен получать исключение.
 * @uses src/features/approvals
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const { health } = require('../src/features/approvals');

test('/health собирается и отдаёт ожидаемые поля', () => {
  const payload = health();
  assert.equal(payload.ok, true);
  assert.match(payload.version, /^\d+\.\d+\.\d+$/);
  assert.equal(typeof payload.uptimeSec, 'number');
  assert.equal(typeof payload.active, 'number');
  assert.equal(typeof payload.queued, 'number');
  assert.ok('apiBase' in payload);
  assert.equal(payload.parallelLimit, 2);
});
