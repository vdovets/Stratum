/**
 * @file test/plan-notices.test.js
 * @role Этап 3 триплекса: авто-строки плана, модели, цели и режима в тему —
 *       без повторов, со склейкой плана (не чаще planGapMs) и тишиной для смены
 *       модели из Telegram.
 * @uses src/features/watchers, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-plan-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const { createWatchers } = require('../src/features/watchers');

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

function event(seq, type, data) {
  return { type: 'event', event: { type, seq, data } };
}

function makeApi() {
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
    call: async () => ({ records: [] }),
  };
  return api;
}

// Часы и планировщик под контролем теста: склейка проверяется без ожидания.
function makeHarness(options = {}) {
  const api = makeApi();
  const sent = [];
  const timers = [];
  const clock = { at: 1_000_000 };
  const w = createWatchers({
    getApi: async () => api,
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); return { ok: true }; },
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async () => {},
    now: () => clock.at,
    schedule: (ms, cb) => { timers.push({ ms, cb, at: clock.at + ms }); return timers.length; },
    planGapMs: 10000,
    ...options,
  });
  return { api, w, sent, timers, clock };
}

function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

async function setup(t, options = {}) {
  resetBindings();
  const h = makeHarness(options);
  t.after(() => h.w.stopAll());
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  h.w.sync();
  await waitFor(() => h.api.handler);
  return h;
}

const TODOS_1 = [
  { content: 'Разобрать журнал', status: 'completed' },
  { content: 'Написать модуль', status: 'in_progress' },
];

test('план: todo/write приходит в тему сводкой и не повторяется', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'todo/write', { todos: TODOS_1 }));
  await waitFor(() => h.sent.length === 1);
  assert.match(h.sent[0].text, /^📋 План: 2 пункта · ✅ 1 · ▶️ 1/);
  assert.match(h.sent[0].text, /▶️ Сейчас: Написать модуль/);

  // Тот же план ещё раз (догон, повторный тул-вызов) — тишина.
  h.api.handler(event(12, 'todo/write', { todos: TODOS_1 }));
  await tick(20);
  assert.equal(h.sent.length, 1);
});

test('план: два изменения подряд склеиваются — одна строка с последним состоянием', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'todo/write', { todos: TODOS_1 }));
  await waitFor(() => h.sent.length === 1);

  // Второе изменение в пределах planGapMs: уходит не сразу, а по таймеру.
  h.api.handler(event(12, 'todo/write', { todos: [
    { content: 'Разобрать журнал', status: 'completed' },
    { content: 'Написать модуль', status: 'completed' },
    { content: 'Прогнать тесты', status: 'in_progress' },
  ] }));
  await tick(20);
  assert.equal(h.sent.length, 1, 'внутри окна склейки строка не уходит сразу');
  assert.equal(h.timers.length, 1);
  assert.equal(h.timers[0].ms, 10000);

  // Ещё одно изменение до срабатывания таймера — очередь не растёт.
  h.api.handler(event(13, 'todo/write', { todos: [
    { content: 'Все сделано', status: 'completed' },
  ] }));
  assert.equal(h.timers.length, 1, 'новая строка ждёт того же таймера');

  h.clock.at += 10000;
  h.timers[0].cb();
  await waitFor(() => h.sent.length === 2);
  assert.match(h.sent[1].text, /📋 План: 1 пункт/);
  assert.match(h.sent[1].text, /Сейчас ничего не в работе/);
});

test('модель: строка один раз, повтор не дублируется', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-flash' }));
  await waitFor(() => h.sent.length === 1);
  assert.equal(h.sent[0].text, '🧠 Модель: deepseek-official/deepseek-flash');
  h.api.handler(event(12, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-flash' }));
  await tick(20);
  assert.equal(h.sent.length, 1);
});

test('модель: смена из Telegram не дублируется (muteModelNotice)', async (t) => {
  const h = await setup(t);
  h.w.muteModelNotice('session-a');
  h.api.handler(event(11, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-pro' }));
  await tick(20);
  assert.equal(h.sent.length, 0, 'команда /model уже ответила, зеркальная строка лишняя');

  // После тишины смена снова видна (и повтор того же выбора — нет).
  h.clock.at += 61000;
  h.api.handler(event(12, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-pro' }));
  await tick(20);
  assert.equal(h.sent.length, 0, 'тот же выбор второй раз — не новость');
  h.api.handler(event(13, 'model/selection', { provider: 'deepseek-official', model: 'deepseek-flash' }));
  await waitFor(() => h.sent.length === 1);
});

test('цель: create и complete дают строки, повтор той же ревизии — тишина', async (t) => {
  const h = await setup(t);
  const goal = { id: 'g1', revision: 1, objective: 'Довести триплекс', phase: 'active' };
  h.api.handler(event(11, 'goal/change', { operation: 'create', goal }));
  await waitFor(() => h.sent.length === 1);
  assert.match(h.sent[0].text, /🎯 Цель поставлена: Довести триплекс/);

  h.api.handler(event(12, 'goal/change', { operation: 'create', goal }));
  await tick(20);
  assert.equal(h.sent.length, 1);

  h.api.handler(event(13, 'goal/change', { operation: 'complete', goal: { ...goal, revision: 2, phase: 'complete' } }));
  await waitFor(() => h.sent.length === 2);
  assert.match(h.sent[1].text, /✅ Цель достигнута: Довести триплекс/);
});

test('режим плана: первый снимок молчит, смена режима — строка', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'plan/mode', { active: false }));
  await tick(20);
  assert.equal(h.sent.length, 0, 'выключенный режим сам по себе не новость');
  h.api.handler(event(12, 'plan/mode', { active: true }));
  await waitFor(() => h.sent.length === 1);
  assert.match(h.sent[0].text, /🧭 Режим плана: включён/);
  h.api.handler(event(13, 'plan/mode', { active: false }));
  await waitFor(() => h.sent.length === 2);
  assert.match(h.sent[1].text, /🧭 Режим плана: выключен/);
});

test('режим плана: первый же «включён» после старта не теряется', async (t) => {
  const h = await setup(t);
  // Watcher поднялся, когда режим уже был включён: первый кадр — и есть смена.
  h.api.handler(event(11, 'plan/mode', { active: true }));
  await waitFor(() => h.sent.length === 1);
  assert.match(h.sent[0].text, /🧭 Режим плана: включён/);
});

test('склейка: после отвязки темы склеенная строка в мёртвую цель не уходит', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'todo/write', { todos: TODOS_1 }));
  await waitFor(() => h.sent.length === 1);
  h.api.handler(event(12, 'todo/write', { todos: [{ content: 'Ещё', status: 'in_progress' }] }));
  assert.equal(h.timers.length, 1);
  bindings.unbind(42, 7);
  h.w.sync();
  h.clock.at += 10000;
  h.timers[0].cb();
  await tick(20);
  assert.equal(h.sent.length, 1, 'в отвязанную тему ничего не пишем');
});

test('план: снятый план не порождает строки, вернувшийся — порождает', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'todo/write', { todos: TODOS_1 }));
  await waitFor(() => h.sent.length === 1);
  h.api.handler(event(12, 'todo/write', { todos: null }));
  await tick(20);
  assert.equal(h.sent.length, 1, 'null — это «плана нет», в тему не пишем');

  // Новый план приходит после смены null, но внутри окна склейки — по таймеру.
  h.api.handler(event(13, 'todo/write', { todos: [{ content: 'Новый пункт', status: 'in_progress' }] }));
  await tick(20);
  assert.equal(h.sent.length, 1);
  h.clock.at += 10000;
  h.timers[0].cb();
  await waitFor(() => h.sent.length === 2);
  assert.match(h.sent[1].text, /📋 План: 1 пункт/);
});

test('наблюдаемость: /metrics знает про строки плана', async (t) => {
  const h = await setup(t);
  h.api.handler(event(11, 'goal/change', { operation: 'create', goal: { id: 'g', revision: 1, objective: 'x', phase: 'active' } }));
  await waitFor(() => h.sent.length === 1);
  assert.equal(h.w.stats().notices, 1);
});
