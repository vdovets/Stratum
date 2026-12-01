/**
 * @file test/bindings.test.js
 * @role Тесты модели привязок: миграция threads, инвариант одной primary (B7), General (B8), stale.
 * @uses src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-bindings-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const { state } = require('../src/store');
const bindings = require('../src/features/bindings');

function reset() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
  state.threads = {};
  state.bindings = {};
}

test('ключ темы нормализован, General — threadId 0', () => {
  assert.equal(bindings.keyOf(-1001, undefined), '-1001:0');
  assert.deepEqual(bindings.parseKey('-1001:0'), { chatId: -1001, threadId: 0 });
  assert.deepEqual(bindings.parseKey('42:17'), { chatId: 42, threadId: 17 });
});

test('миграция threads → bindings: запись active, threads остаётся проекцией', () => {
  reset();
  state.threads = {
    '42:7': { sessionId: 'session-old', title: 'Старая', area: '/workspace/projects/crypto', topicName: 'crypto · Старая' },
    '42:0': { area: '/workspace' },
  };
  state.bindings = {};
  const moved = bindings.migrate();
  assert.equal(moved, 2);
  const active = bindings.get(42, 7);
  assert.equal(active.status, 'active');
  assert.equal(active.sessionId, 'session-old');
  assert.equal(active.primary, true);
  assert.equal(bindings.get(42, 0).status, 'pending');
  assert.equal(state.threads['42:7'].sessionId, 'session-old');
  assert.equal(bindings.migrate(), 0, 'повторная миграция ничего не дублирует');
});

test('идемпотентность: повторный bind той же темы не создаёт дубль', () => {
  reset();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A2' });
  assert.equal(bindings.list().length, 1);
  assert.equal(bindings.get(42, 7).title, 'A2');
});

test('B7: одна primary на сессию; вторая тема без алиаса получает отказ', () => {
  reset();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  const refused = bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A' });
  assert.equal(refused.ok, false);
  assert.equal(refused.error, 'already-bound');
  assert.deepEqual(refused.conflicts, ['42:7']);
  assert.equal(bindings.list().length, 1);

  const alias = bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A', alias: true });
  assert.equal(alias.ok, true);
  assert.equal(bindings.get(42, 8).primary, false);
  assert.equal(bindings.get(42, 7).primary, true);
  assert.equal(bindings.primaryForSession('session-a').key, '42:7');
});

test('B7: --move переносит primary, старая тема становится orphan', () => {
  reset();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  const moved = bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A', move: true });
  assert.equal(moved.ok, true);
  assert.equal(bindings.get(42, 7).status, 'orphan');
  assert.equal(bindings.get(42, 7).primary, false);
  assert.equal(bindings.get(42, 8).status, 'active');
  assert.equal(bindings.primaryForSession('session-a').key, '42:8');
});

test('B8: General (threadId=0) — валидная привязка и снимается как любая другая', () => {
  reset();
  bindings.bind({ chatId: 42, threadId: 0, sessionId: 'session-g', title: 'General' });
  assert.equal(bindings.get(42, 0).sessionId, 'session-g');
  assert.equal(bindings.activeTargets('session-g')[0], '42:0');
  const removed = bindings.unbind(42, 0);
  assert.equal(removed.sessionId, 'session-g');
  assert.equal(bindings.get(42, 0), null);
});

test('stale: уведомление считается один раз, stale не входит в цели watcher', () => {
  reset();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  const first = bindings.markSessionStale('session-a', 'archived');
  assert.deepEqual(first.map((x) => x.key), ['42:7']);
  assert.equal(bindings.get(42, 7).status, 'stale');
  assert.deepEqual(bindings.markSessionStale('session-a', 'archived'), []);
  assert.deepEqual(bindings.activeTargets('session-a'), []);
  assert.deepEqual(bindings.projection(), {}, 'stale не попадает в проекцию для отката');
});
