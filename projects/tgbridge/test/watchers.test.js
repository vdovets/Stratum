/**
 * @file test/watchers.test.js
 * @role Тесты watcher'ов без сети: B1 (старт после привязки), B2/B7 (multi-target),
 *       B3 (backoff и stale), B4 (удаление темы), B11 (догон по курсору), B12 (ошибка доставки).
 * @uses src/features/watchers, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-watchers-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const { createWatchers } = require('../src/features/watchers');
const { notePrompt } = require('../src/lib/mirror');

const tick = (ms = 5) => new Promise((resolve) => { setTimeout(resolve, ms); });

function waitFor(check, timeoutMs = 800) {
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

function assistantEvent(seq, text) {
  return {
    type: 'event',
    event: {
      type: 'assistant/message', seq,
      data: { id: 'a' + seq, message: { content: [{ type: 'text', text }] } },
    },
  };
}

function turnEnd(seq) { return { type: 'event', event: { type: 'turn/end', seq, data: {} } }; }

function userEvent(seq, text) {
  return {
    type: 'event',
    event: {
      type: 'user/message', seq,
      data: { id: 'm' + seq, message: { content: [{ type: 'text', text }] } },
    },
  };
}

function makeApi(overrides = {}) {
  const api = {
    handler: null,
    calls: 0,
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, options) => {
      api.calls += 1;
      api.handler = onFrame;
      onFrame({ type: 'snapshot', cursor: 10 });
      return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error('aborted'));
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async () => ({ records: [] }),
    ...overrides,
  };
  return api;
}

function makeWatchers(api, options = {}) {
  const sent = [];
  const general = [];
  const watcherManager = createWatchers({
    getApi: async () => api,
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); return { ok: true }; },
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async (text) => { general.push(text); },
    ...options,
  });
  return { w: watcherManager, sent, general };
}

function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

test('B1: привязка сразу поднимает watcher — зеркало без рестарта', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  const synced = w.sync();
  assert.equal(synced.watchers, 1);
  await waitFor(() => api.handler);
  api.handler(userEvent(11, 'привет из веба'));
  await waitFor(() => sent.length === 1);
  assert.deepEqual(sent[0], { chatId: 42, threadId: 7, text: '👤 (веб) привет из веба' });
});

test('B2: вторая тема без алиаса не молчит, алиас получает fan-out', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  const refused = bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A' });
  assert.equal(refused.ok, false);
  assert.deepEqual(w.sync().targets, 1);

  const alias = bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A', alias: true });
  assert.equal(alias.ok, true);
  assert.deepEqual(w.sync(), { watchers: 1, targets: 2 });
  await waitFor(() => api.handler);
  api.handler(userEvent(12, 'в обе темы'));
  await waitFor(() => sent.length === 2);
  assert.deepEqual(sent.map((x) => x.threadId).sort(), [7, 8]);
});

test('B3: session/not-found даёт backoff и stale, без спама', async () => {
  resetBindings();
  const delays = [];
  const gone = [];
  const api = makeApi({
    follow: async () => {
      const error = new Error('session/not-found: not-found — сессии нет');
      error.code = 'not-found';
      throw error;
    },
  });
  const { w } = makeWatchers(api, {
    delay: async (ms) => { delays.push(ms); },
    onGone: async (sessionId) => { gone.push(sessionId); bindings.markSessionStale(sessionId, 'not-found'); },
  });
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  const state = w.debugState('session-a');
  await state.done;
  assert.deepEqual(delays, [3000, 30000, 300000, 300000]);
  assert.deepEqual(gone, ['session-a']);
  assert.equal(bindings.get(42, 7).status, 'stale');
  assert.equal(w.size(), 0, 'после 5 ошибок watcher остановлен');
  assert.equal(w.stats().stopped, 1);
});

test('B13: таймаут потока — не реконнект и не ошибка, watcher переподписывается', async (t) => {
  resetBindings();
  const errors = [];
  const delays = [];
  let calls = 0;
  const api = makeApi({
    follow: (address, onFrame, options) => {
      calls += 1;
      if (calls <= 3) return Promise.reject(new Error('session/follow: таймаут потока'));
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
  });
  const { w } = makeWatchers(api, {
    delay: async (ms) => { delays.push(ms); },
    log: { log() {}, error: (...args) => { errors.push(args.join(' ')); } },
  });
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => calls >= 4);
  assert.equal(w.stats().reconnects, 0, 'штатный таймаут не реконнект');
  assert.deepEqual(errors, [], 'таймаут не пишется как ошибка');
  assert.deepEqual(delays, [], 'без backoff: сразу переподписка');
  const state = w.debugState('session-a');
  assert.equal(state.running, true);
  assert.equal(state.consecutiveErrors, 0);
  assert.equal(w.size(), 1);
});

test('B13: реальная ошибка по-прежнему видна: лог, backoff, watcher не сдался', async (t) => {
  resetBindings();
  const errors = [];
  const delays = [];
  let calls = 0;
  const api = makeApi({
    follow: (address, onFrame, options) => {
      calls += 1;
      if (calls <= 2) return Promise.reject(new Error('session/follow: HTTP 502 Bad Gateway'));
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
  });
  const { w } = makeWatchers(api, {
    delay: async (ms) => { delays.push(ms); },
    log: { log() {}, error: (...args) => { errors.push(args.join(' ')); } },
  });
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => calls >= 3);
  // С 1.7.3 обрыв считается в wsDrops, а реконнектом — только повторный сбой подряд:
  // иначе залп по всем подпискам раздувает /metrics (находка 05.12).
  assert.equal(w.stats().wsDrops, 2, 'каждая неудачная подписка — обрыв');
  assert.equal(w.stats().reconnects, 1, 'реконнект — со второго сбоя подряд');
  assert.deepEqual(delays, [3000, 30000]);
  // В окне гейта — одна строка: факт сбоя не теряется, но и не множится на 12 сессий.
  assert.equal(errors.length, 1, 'в одном окне одна строка, получено: ' + errors.length);
  assert.match(errors[0], /watcher: .*HTTP 502/);
  assert.equal(w.size(), 1, 'watcher не сдался');
});

test('B4: удаление темы снимает цель; watcher живёт для других целей и умирает без них', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-a', title: 'A', alias: true });
  w.sync();
  await waitFor(() => api.handler);
  const state = w.debugState('session-a');

  bindings.unbind(42, 8);
  w.sync();
  assert.equal(state.abort.signal.aborted, false);
  assert.deepEqual([...state.targets], ['42:7']);
  api.handler(userEvent(13, 'только в семь'));
  await waitFor(() => sent.length === 1);
  assert.equal(sent[0].threadId, 7);

  bindings.unbind(42, 7);
  w.sync();
  assert.equal(state.abort.signal.aborted, true);
  await tick();
  assert.equal(w.size(), 0);
});

test('B11: реконнект догоняет пропущенные сообщения по курсору', async (t) => {
  resetBindings();
  const sent = [];
  let call = 0;
  const api = makeApi({
    follow: (address, onFrame, options) => {
      call += 1;
      if (call === 1) {
        onFrame({ type: 'snapshot', cursor: 5 });
        onFrame(userEvent(6, 'шесть'));
        return Promise.reject(new Error('socket closed'));
      }
      onFrame({ type: 'snapshot', cursor: 9 });
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async () => ({
      records: [6, 7, 8, 9].map((seq) => ({ event: { type: 'user/message', seq, data: { id: 'm' + seq, message: { content: [{ type: 'text', text: 'msg ' + seq }] } } } })),
    }),
  });
  const { w } = makeWatchers(api, {
    send: async (chatId, threadId, text) => { sent.push(text); return { ok: true }; },
  });
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => sent.length === 4);
  assert.deepEqual(sent, ['👤 (веб) шесть', '👤 (веб) msg 7', '👤 (веб) msg 8', '👤 (веб) msg 9']);
  assert.equal(w.stats().gaps, 1);
});

test('B12: ошибка доставки не глотается, уведомление один раз', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, general } = makeWatchers(api, {
    send: async () => ({ ok: false, error: 'boom' }),
  });
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => api.handler);

  api.handler(userEvent(21, 'первое'));
  await waitFor(() => w.stats().mirrorFailed === 1);
  assert.equal(general.length, 1);
  api.handler(userEvent(22, 'второе'));
  await waitFor(() => w.stats().mirrorFailed === 2);
  assert.equal(general.length, 1, 'в General пишем только о первом сбое');
});

test('этап 2: ответ ассистента из веба зеркалится в тему', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => api.handler);

  api.handler(userEvent(31, 'вопрос из веба'));
  api.handler(assistantEvent(32, 'ответ из веба'));
  await waitFor(() => sent.length === 2);
  assert.deepEqual(sent.map((x) => x.text), ['👤 (веб) вопрос из веба', '🤖 (веб) ответ из веба']);
});

test('этап 2: ход из Telegram не дублируется зеркалом ответа', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => api.handler);

  notePrompt('session-a', 'задача из тг');
  w.setTelegramTurn('session-a', true);
  api.handler(userEvent(41, 'задача из тг'));
  api.handler(assistantEvent(42, 'ответ, который tasks уже отправил'));
  await tick(20);
  assert.equal(sent.length, 0, 'ни промпт, ни ответ не зеркалятся');

  api.handler(turnEnd(43));
  api.handler(assistantEvent(44, 'следующий ответ из веба'));
  await waitFor(() => sent.length === 1);
  assert.equal(sent[0].text, '🤖 (веб) следующий ответ из веба');
});

test('этап 2: догон после реконнекта зеркалит и ответ ассистента', async (t) => {
  resetBindings();
  const sent = [];
  let call = 0;
  const api = makeApi({
    follow: (address, onFrame, options) => {
      call += 1;
      if (call === 1) {
        onFrame({ type: 'snapshot', cursor: 5 });
        return Promise.reject(new Error('socket closed'));
      }
      onFrame({ type: 'snapshot', cursor: 9 });
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async () => ({
      records: [
        { event: { type: 'user/message', seq: 6, data: { id: 'u6', message: { content: [{ type: 'text', text: 'вопрос' }] } } } },
        { event: { type: 'assistant/message', seq: 7, data: { id: 'a7', message: { content: [{ type: 'text', text: 'ответ' }] } } } },
      ],
    }),
  });
  const { w } = makeWatchers(api, {
    send: async (chatId, threadId, text) => { sent.push(text); return { ok: true }; },
  });
  t.after(() => w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => sent.length === 2);
  assert.deepEqual(sent, ['👤 (веб) вопрос', '🤖 (веб) ответ']);
});

test('этап 2: буфер дедупликации ограничен, свежие seq не дублируются', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, sent } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  w.sync();
  await waitFor(() => api.handler);

  // 590 кадров подряд: буфер должен остановиться на лимите, а не очищаться целиком.
  for (let seq = 11; seq <= 600; seq += 1) api.handler(assistantEvent(seq, 'x' + seq));
  const st = w.debugState('session-a');
  assert.equal(st.seen.size, 500, 'буфер не растёт бесконечно');
  assert.equal(sent.length, 590);

  // Повтор кадра, который ещё в буфере, не должен создать второе сообщение.
  api.handler(assistantEvent(600, 'x600'));
  api.handler(assistantEvent(570, 'x570'));
  await tick(20);
  assert.equal(sent.length, 590, 'повтор в пределах буфера отбрасывается');
  assert.equal(w.debugState('session-a').seen.size, 500);
});
