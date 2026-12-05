/**
 * @file test/watcher-noise.test.js
 * @role Обрывы подписки не заливают лог и не раздувают «реконнекты»: одиночный обрыв
 *       считается `wsDrops`, реконнектом — только повторный сбой подряд.
 * @uses src/features/watchers, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-watcher-noise-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const { createWatchers } = require('../src/features/watchers');

const tick = (ms = 10) => new Promise((resolve) => { setTimeout(resolve, ms); });

function waitFor(check, timeoutMs = 1000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const step = () => {
      let value;
      try { value = check(); } catch (e) { return reject(e); }
      if (value) return resolve(value);
      if (Date.now() - started > timeoutMs) return reject(new Error('waitFor: таймаут'));
      setTimeout(step, 5);
    };
    step();
  });
}

/** Привязки изолированы: каждый тест начинает с чистого листа. */
function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

function collector() {
  const lines = [];
  return {
    lines,
    log: { log() {}, warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) },
  };
}

test('одиночный обрыв — это wsDrops, а не реконнект', async (t) => {
  resetBindings();
  let attempts = 0;
  const api = {
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: async (address, onFrame, options) => {
      attempts += 1;
      // Первая подписка падает, вторая (после backoff 3 с, который в тесте мгновенный) — живёт.
      if (attempts === 1) {
        const error = new Error('session/follow: ошибка WebSocket');
        throw error;
      }
      if (options && options.onReady) options.onReady();
      await new Promise((resolve) => { options.signal.addEventListener('abort', resolve, { once: true }); });
      return undefined;
    },
    call: async () => ({ records: [] }),
  };
  const { log, lines } = collector();
  const w = createWatchers({
    getApi: async () => api,
    send: async () => ({ ok: true }),
    delay: async () => {},
    log,
    notifyGeneral: async () => {},
  });
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => attempts >= 2);

  const stats = w.stats();
  assert.equal(stats.wsDrops, 1, 'обрыв посчитан как wsDrops');
  assert.equal(stats.reconnects, 0, 'одиночное падение не должно называться реконнектом');
  assert.ok(lines.some((line) => /WebSocket/.test(line)), 'факт сбоя всё равно попадает в лог');
});

test('повторный сбой подряд — уже реконнект', async (t) => {
  resetBindings();
  let attempts = 0;
  const api = {
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: async () => {
      attempts += 1;
      throw new Error('session/follow: ошибка WebSocket');
    },
    call: async () => ({ records: [] }),
  };
  const { log } = collector();
  const w = createWatchers({
    getApi: async () => api,
    send: async () => ({ ok: true }),
    delay: async () => {},
    log,
    notifyGeneral: async () => {},
  });
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => attempts >= 3);
  w.stopAll();
  await tick(20);

  const stats = w.stats();
  assert.ok(stats.wsDrops >= 3, 'каждая попытка — обрыв, получено ' + stats.wsDrops);
  assert.equal(stats.reconnects, stats.wsDrops - 1, 'реконнект — со второго сбоя подряд');
});

test('лог: падение всех подписок в одном окне — одна строка, а не по строке на сессию', async (t) => {
  resetBindings();
  const api = {
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: async () => { throw new Error('session/follow: ошибка WebSocket'); },
    call: async () => ({ records: [] }),
  };
  const { log, lines } = collector();
  const w = createWatchers({
    getApi: async () => api,
    send: async () => ({ ok: true }),
    delay: async () => {},
    log,
    notifyGeneral: async () => {},
  });
  t.after(() => w.stopAll());

  for (const id of ['s1', 's2', 's3', 's4', 's5']) {
    bindings.bind({ chatId: 42, threadId: Number(id.slice(1)) + 10, sessionId: 'session-' + id, title: id });
  }
  w.sync();
  await waitFor(() => w.stats().wsDrops >= 15);

  const ws = lines.filter((line) => /WebSocket/.test(line));
  assert.equal(ws.length, 1, 'в окне должна быть одна строка, получено: ' + ws.length);
  assert.match(ws[0], /session\/follow/, 'строка говорит, что именно оборвалось');
  // Формат строки с числом повторов проверяет test/poll-noise.test.js (юнит-тест гейта).
});
