/**
 * @file test/reliability.test.js
 * @role Этап 5 триплекса: догон событий-новостей, /health sync.lastSeq и напоминание
 *       о ждущем ходе после рестарта моста.
 * @uses src/features/watchers, src/features/restore, src/features/approvals, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-reliab-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');

global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) });

const bindingModel = require('../src/features/bindings');
const { createWatchers } = require('../src/features/watchers');
const restore = require('../src/features/restore');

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

function resetBindings() {
  for (const b of bindingModel.list()) bindingModel.unbind(b.chatId, b.threadId);
}

// --- восстановление ждущего хода после рестарта моста ------------------------

test('restore: текст различает подтверждение, вопрос и оба сразу', () => {
  assert.match(restore.restoreText(['approval']), /ждёт подтверждения/);
  assert.match(restore.restoreText(['question']), /ждёт ответа на вопрос/);
  assert.match(restore.restoreText(['approval', 'question']), /подтверждения и ответа на вопрос/);
  assert.match(restore.restoreText(['other']), /ждёт ответа\./);
});

test('restore: ждущему ходу строка в тему, алиас тоже получает', async () => {
  const rows = [
    { chatId: 42, threadId: 7, sessionId: 'session-wait', status: 'active', key: '42:7' },
    { chatId: 42, threadId: 8, sessionId: 'session-wait', status: 'active', key: '42:8', alias: true },
    { chatId: 42, threadId: 9, sessionId: 'session-idle', status: 'active', key: '42:9' },
  ];
  const sent = [];
  const states = {
    'session-wait': { pendingInput: ['approval'] },
    'session-idle': { pendingInput: [] },
  };
  const result = await restore.restorePendingInputs({
    api: { state: async (sid) => states[sid] },
    list: () => rows,
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); },
    log: { error() {} },
  });
  assert.deepEqual(result, { checked: 2, told: 2, waiting: 1 });
  assert.deepEqual(sent.map((m) => m.threadId), [7, 8], 'обе темы одной сессии');
  assert.match(sent[0].text, /⏳ Ход в этой сессии ждёт подтверждения/);
});

test('restore: ошибка состояния одной сессии не мешает остальным', async () => {
  const rows = [
    { chatId: 42, threadId: 7, sessionId: 'session-broken', status: 'active' },
    { chatId: 42, threadId: 8, sessionId: 'session-wait', status: 'active' },
  ];
  const errors = [];
  const sent = [];
  const result = await restore.restorePendingInputs({
    api: { state: async (sid) => { if (sid === 'session-broken') throw new Error('нет связи'); return { pendingInput: ['question'] }; } },
    list: () => rows,
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); },
    log: { error: (...args) => errors.push(args.join(' ')) },
  });
  assert.equal(result.told, 1);
  assert.equal(sent.length, 1);
  assert.ok(errors.length >= 1, 'сбой записан в лог');
});

// --- /health: курсор по темам ------------------------------------------------

test('/health: sync.lastSeq показывает, где стоит каждая тема', () => {
  const { syncState } = require('../src/features/approvals');
  const rows = [
    { chatId: 42, threadId: 7, sessionId: 'session-a', status: 'active' },
    { chatId: 42, threadId: 8, sessionId: 'session-b', status: 'active' },
    { chatId: 42, threadId: 9, sessionId: 'session-stale', status: 'stale' },
  ];
  const states = { 'session-a': { lastSeq: 100 }, 'session-b': { lastSeq: 200 } };
  const sync = syncState({ rows, stateOf: (sid) => states[sid] });
  assert.equal(sync.topics, 2, 'stale-темы в курсор не входят');
  assert.deepEqual(sync.lastSeq, { '42:7': 100, '42:8': 200 });
  assert.deepEqual(syncState({ rows: [], stateOf: () => null }), { topics: 0, lastSeq: {} });
});

// --- догон событий-новостей --------------------------------------------------

function event(seq, type, data) {
  return { type: 'event', event: { type, seq, data } };
}

test('догон: пропущенные события плана не теряются, промежуточные не спамят', async (t) => {
  resetBindings();
  const calls = [];
  const api = {
    handler: null,
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, options) => {
      api.handler = onFrame;
      // Сначала snapshot на 10, потом «прыжок» курсора на 40 — в дыре лежат планы и модель.
      onFrame({ type: 'snapshot', cursor: 10 });
      setTimeout(() => onFrame({ type: 'snapshot', cursor: 40 }), 5);
      return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error('aborted'));
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async (endpoint) => {
      if (endpoint !== 'session/page') return { records: [] };
      calls.push(endpoint);
      const ev = (seq, type, data) => ({ event: { type, seq, data, time: Date.now() } });
      return { records: [
        ev(12, 'todo/write', { todos: [{ content: 'Старый план', status: 'pending' }] }),
        ev(20, 'todo/write', { todos: [{ content: 'Шаг 1', status: 'completed' }, { content: 'Шаг 2', status: 'in_progress' }] }),
        ev(31, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-pro' }),
        ev(35, 'user/message', { id: 'm1', message: { content: [{ type: 'text', text: 'привет' }] } }),
      ] };
    },
    state: async () => ({ pendingInput: [] }),
  };
  const sent = [];
  const w = createWatchers({
    getApi: async () => api,
    send: async (chatId, threadId, text) => { sent.push(text); return { ok: true }; },
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async () => {},
  });
  t.after(() => w.stopAll());
  bindingModel.bind({ chatId: 42, threadId: 7, sessionId: 'session-gap', title: 'Gap' });
  w.sync();
  await waitFor(() => sent.length >= 3);
  await tick(30);
  // Сообщение из дыры и по одной строке на каждый вид новости (последнее состояние).
  assert.ok(sent.some((s) => /👤 \(веб\) привет/.test(s)), 'сообщение догнано');
  const plans = sent.filter((s) => s.startsWith('📋 План:'));
  assert.equal(plans.length, 1, 'два todo_write → одна строка с последним состоянием');
  assert.match(plans[0], /Шаг 2/, 'в строке последнее состояние плана');
  assert.equal(sent.filter((s) => s.startsWith('🧠 Модель:')).length, 1);
  resetBindings();
});

test('догон: то же состояние после повторного догона не дублируется', async (t) => {
  resetBindings();
  const api = {
    handler: null,
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, options) => {
      api.handler = onFrame;
      onFrame({ type: 'snapshot', cursor: 10 });
      return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error('aborted'));
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async () => ({ records: [
      { event: { type: 'goal/change', seq: 12, time: Date.now(), data: { operation: 'create', goal: { id: 'g', revision: 1, objective: 'Цель', phase: 'active' } } } },
    ] }),
    state: async () => ({ pendingInput: [] }),
  };
  const sent = [];
  const w = createWatchers({ getApi: async () => api, send: async (c, t2, text) => { sent.push(text); return { ok: true }; }, delay: async () => {}, log: { log() {}, error() {} }, notifyGeneral: async () => {} });
  t.after(() => w.stopAll());
  bindingModel.bind({ chatId: 42, threadId: 7, sessionId: 'session-gap2', title: 'G' });
  w.sync();
  await waitFor(() => api.handler);   // subscribe открыта — можно двигать курсор
  api.handler({ type: 'snapshot', cursor: 30 });   // первый разрыв: в нём goal/change
  await waitFor(() => sent.length === 1);
  api.handler({ type: 'snapshot', cursor: 60 });   // второй разрыв с тем же событием в окне
  await tick(40);
  assert.equal(sent.length, 1, 'повтор того же goal/change ключом дедупа молчит');
  resetBindings();
});
