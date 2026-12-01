/**
 * @file test/metrics.test.js
 * @role Проверка метрик: снимок, экран /metrics, поля /health, счётчики очереди и stale.
 * @uses src/features/metrics, src/features/approvals, src/features/bindings, src/commands
 */
'use strict';
const path = require('node:path');
const os = require('node:os');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = path.join(os.tmpdir(), `tgbridge-metrics-${process.pid}.json`);

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 1 } }),
    text: async () => '',
  };
};

const metrics = require('../src/features/metrics');
const bindingModel = require('../src/features/bindings');
const runtime = require('../src/runtime');
const { health } = require('../src/features/approvals');
const { handleCommand } = require('../src/commands');

const lastText = () => {
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  return sent.length ? sent[sent.length - 1].body.text : '';
};

beforeEach(() => {
  metrics.reset();
  runtime.queue.length = 0;
  runtime.counters.active = 0;
  calls.length = 0;
});

test('метрики: снимок отдаёт зеркало, watcher\'ы, привязки и очередь числами', () => {
  const s = metrics.snapshot();
  for (const key of ['delivered', 'failed', 'gaps']) assert.equal(typeof s.mirror[key], 'number', `mirror.${key}`);
  for (const key of ['avgMs', 'maxMs', 'lastMs']) assert.equal(typeof s.mirror.lag[key], 'number', `lag.${key}`);
  for (const key of ['running', 'targets', 'reconnects', 'started', 'stopped']) assert.equal(typeof s.watchers[key], 'number', `watchers.${key}`);
  for (const key of ['active', 'stale', 'total']) assert.equal(typeof s.bindings[key], 'number', `bindings.${key}`);
  for (const key of ['now', 'active', 'enqueued', 'started', 'stopped', 'dropped', 'turns', 'errors']) {
    assert.equal(typeof s.queue[key], 'number', `queue.${key}`);
  }
  assert.equal(typeof s.uptimeSec, 'number');
});

test('метрики: счётчики очереди и ходов попадают в снимок', () => {
  metrics.queueEnqueued();
  metrics.queueEnqueued();
  metrics.queueStarted();
  metrics.queueStopped();
  metrics.queueDropped(2);
  metrics.turnStarted();
  metrics.turnFailed();
  const s = metrics.snapshot();
  assert.equal(s.queue.enqueued, 2);
  assert.equal(s.queue.started, 1);
  assert.equal(s.queue.stopped, 1);
  assert.equal(s.queue.dropped, 2);
  assert.equal(s.queue.turns, 1);
  assert.equal(s.queue.errors, 1);
});

test('метрики: stale-привязка видна в снимке', () => {
  bindingModel.bind({ chatId: 42, threadId: 7, sessionId: 'session-metrics-1', title: 'Метрики' });
  bindingModel.setStatus('42:7', 'stale');
  const s = metrics.snapshot();
  assert.equal(s.bindings.stale, 1);
  assert.equal(s.bindings.active, 0);
});

test('метрики: экран /metrics собирается из снимка', async () => {
  await handleCommand('/metrics', '', 42, 0, 'owner');
  const text = lastText();
  assert.match(text, /Метрики моста с \d{2}:\d{2}/);
  assert.match(text, /Зеркало: доставлено \d+, ошибок \d+/);
  assert.match(text, /Очередь: сейчас \d+, выполняется \d+/);
  assert.match(text, /Привязки: активных \d+, stale \d+/);
  assert.match(text, /Аптайм:/);
});

test('метрики: viewer тоже видит /metrics', async () => {
  await handleCommand('/metrics', '', 42, 0, 'viewer');
  assert.match(lastText(), /Метрики моста/);
});

test('/health отдаёт метрики зеркала, реконнекты и stale', () => {
  const h = health();
  assert.equal(h.ok, true);
  assert.equal(typeof h.mirror.delivered, 'number');
  assert.equal(typeof h.mirror.failed, 'number');
  assert.equal(typeof h.mirror.lagAvgMs, 'number');
  assert.equal(typeof h.reconnects, 'number');
  assert.equal(typeof h.stale, 'number');
  assert.equal(typeof h.queued, 'number');
  assert.equal(h.parallelLimit, 2);
});
