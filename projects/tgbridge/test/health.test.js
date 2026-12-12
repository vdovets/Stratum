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
  assert.equal(typeof payload.mirror.delivered, 'number');
  assert.equal(typeof payload.mirror.lagAvgMs, 'number');
  assert.equal(typeof payload.reconnects, 'number');
  assert.equal(typeof payload.stale, 'number');
  assert.ok('apiBase' in payload);
  assert.equal(payload.parallelLimit, 2);
});

test('/health говорит, сколько служебных адресатов видит мост', () => {
  // 12.12: ключ TOPIC_ALIASES потерялся в конфиге, защита «Входящих» выключилась
  // молча — по /health это должно быть видно без чтения логов.
  const payload = health();
  assert.equal(typeof payload.serviceTopics.aliases, 'number');
  assert.ok(payload.serviceTopics.aliases >= 0);
});
