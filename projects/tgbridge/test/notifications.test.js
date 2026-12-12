/**
 * @file test/notifications.test.js
 * @role Этап 4 триплекса: шина уведомлений — тексты, маршрут в тему сессии,
 *       запасной путь в «Алерты», дедуп `sessionId:event:seq`, POST /notify,
 *       и правила классов А+Б.
 * @uses src/features/notifications, src/features/watchers, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-notify-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

// Telegram подменён: видим, что именно ушло в тему. `telegramBroken` — сбой доставки,
// `telegram429` — сколько раз ответить лимитом, прежде чем доставить.
const calls = [];
let telegramBroken = false;
let telegram429 = 0;
global.fetch = async (url, opts) => {
  const method = String(url).split('/').pop();
  calls.push({ method, body: opts && opts.body ? JSON.parse(opts.body) : null });
  if (telegram429 > 0) {
    telegram429 -= 1;
    return { ok: true, json: async () => ({ ok: false, description: 'Too Many Requests: retry after 5' }) };
  }
  if (telegramBroken) return { ok: true, json: async () => ({ ok: false, description: 'boom' }) };
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
};

const bindingModel = require('../src/features/bindings');
const notifications = require('../src/features/notifications');
const approvals = require('../src/features/approvals');
const alertsModule = require('../src/features/alerts');
const { createWatchers } = require('../src/features/watchers');

// Привязки — настоящие, но state моста во временном каталоге (BRIDGE_STATE_FILE).
// Подменять list() нельзя: watchers держит его деструктурированным с загрузки.
function bind(chatId, threadId, sessionId) {
  return bindingModel.bind({ chatId, threadId, sessionId, title: 'A' });
}
function unbindAll() {
  for (const b of bindingModel.list()) bindingModel.unbind(b.chatId, b.threadId);
}

// «Алерты» подменены: проверяем запасной путь, не создавая тем.
let alerts = [];
// notifications зовёт postAlert из модуля alerts (без цикла require), поэтому
// подменяем там, а не в approvals.
alertsModule.postAlert = async (text) => { alerts.push(text); return true; };

const tick = (ms = 5) => new Promise((resolve) => { setTimeout(resolve, ms); });

function sent() { return calls.filter((c) => c.method === 'sendMessage').map((c) => c.body); }

function fakeRequest(payload) {
  const emitter = new EventEmitter();
  setImmediate(() => {
    emitter.emit('data', Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload)));
    emitter.emit('end');
  });
  return emitter;
}

function fakeResponse() {
  const emitter = new EventEmitter();
  const state = { status: 0, body: '', writableEnded: false };
  emitter.writeHead = (status) => { state.status = status; };
  emitter.end = (body) => { state.body = body; state.writableEnded = true; emitDone(); };
  emitter.state = state;
  const waiters = [];
  function emitDone() { for (const fn of waiters) fn(); }
  emitter.done = () => (state.writableEnded ? Promise.resolve() : new Promise((r) => waiters.push(r)));
  return emitter;
}

test.beforeEach(() => {
  notifications.reset();
  unbindAll();
  calls.length = 0;
  alerts = [];
  telegramBroken = false;
  telegram429 = 0;
});

// --- тексты ------------------------------------------------------------------

test('уведомления: текст конца хода — завершение, ошибка, отмена', () => {
  assert.match(notifications.formatTurnEnd({ reason: { kind: 'completed' }, steps: 3, durationMs: 150000, preview: 'готово' }),
    /^✅ Ход завершён · шагов 3 · 2 мин 30 с\n«готово»$/);
  assert.match(notifications.formatTurnEnd({ reason: { kind: 'error', error: { message: 'нет ключа' } } }),
    /^⚠️ Ход прерван ошибкой: нет ключа/);
  assert.match(notifications.formatTurnEnd({ reason: { kind: 'aborted', reason: { kind: 'user' } } }),
    /^⏹ Ход остановлен \(user\)/);
});

test('уведомления: текст фонового задания — завершено, упало, остановлено', () => {
  const base = { label: 'npm run verify', startedAt: 1000, finishedAt: 61000 };
  assert.equal(notifications.formatJobSettled({ ...base, status: 'completed' }),
    '🧾 Фоновое задание завершено: npm run verify · 1 мин 0 с');
  assert.match(notifications.formatJobSettled({ ...base, status: 'failed', detail: 'exit 1' }),
    /^⚠️ Фоновое задание упало: npm run verify · 1 мин 0 с: exit 1$/);
  assert.match(notifications.formatJobSettled({ ...base, status: 'killed' }), /^⏹ Фоновое задание остановлено/);
});

// --- маршрут и дедуп ---------------------------------------------------------

test('уведомления: доставка в тему сессии и дедуп по ключу', async () => {
  bind(42, 7, 'session-a');
  const first = await notifications.notify({ sessionId: 'session-a', text: 'привет', dedupeKey: 'session-a:turn/end:10' });
  assert.deepEqual(first, { ok: true });
  assert.equal(sent()[0].chat_id, 42);
  assert.equal(sent()[0].message_thread_id, 7);
  assert.equal(sent()[0].text, 'привет');

  const second = await notifications.notify({ sessionId: 'session-a', text: 'привет', dedupeKey: 'session-a:turn/end:10' });
  assert.deepEqual(second, { ok: true, skipped: true });
  assert.equal(sent().length, 1, 'тот же ключ второй раз не доставляется');
  assert.deepEqual(notifications.stats().skipped, 1);
});

test('уведомления: сессия без темы уходит в «Алерты», а не теряется', async () => {
  await notifications.notify({ sessionId: 'session-без-темы', text: 'ход упал' });
  assert.deepEqual(alerts, ['ход упал']);
  assert.equal(sent().length, 0);
});

test('уведомления: пустой текст не отправляется', async () => {
  bind(42, 7, 'session-a');
  const result = await notifications.notify({ sessionId: 'session-a', text: '   ' });
  assert.equal(result.ok, false);
  assert.equal(sent().length, 0);
});

// --- события журнала ---------------------------------------------------------

test('события: ход с ошибкой даёт строку класса А, повтор по seq — тишина', async () => {
  bind(42, 7, 'session-a');
  const ev = { type: 'turn/end', seq: 12, data: { turn: 1, reason: { kind: 'error', error: { message: 'лимит токенов' } } } };
  await notifications.notifyEvent({ sessionId: 'session-a', ev });
  assert.match(sent()[0].text, /⚠️ Ход прерван ошибкой: лимит токенов/);
  await notifications.notifyEvent({ sessionId: 'session-a', ev });
  assert.equal(sent().length, 1, 'догон того же события не дублирует строку');
});

test('события: конец веб-хода — превью с шагами и временем', async () => {
  bind(42, 7, 'session-a');
  const ev = { type: 'turn/end', seq: 20, data: { turn: 1, reason: { kind: 'completed' } } };
  await notifications.notifyEvent({ sessionId: 'session-a', ev, turn: { startedAt: Date.now() - 5000, steps: 4, lastAssistant: 'всё готово' } });
  const text = sent()[0].text;
  assert.match(text, /^✅ Ход завершён · шагов 4 · \d+ с/);
  assert.match(text, /«всё готово»/);
});

test('события: фоновое задание — строка класса Б', async () => {
  bind(42, 7, 'session-a');
  const ev = { type: 'job/settled', seq: 30, data: { jobId: 'bash-1', label: 'deploy-tgbridge', status: 'completed', startedAt: 1, finishedAt: 3001 } };
  await notifications.notifyEvent({ sessionId: 'session-a', ev });
  assert.match(sent()[0].text, /^🧾 Фоновое задание завершено: deploy-tgbridge/);
});

test('события: правила классов выключаются флагами', async () => {
  bind(42, 7, 'session-a');
  const cfg = { cfgBridge: { NOTIFY_TURN: '0', NOTIFY_ERRORS: '0', NOTIFY_JOBS: '0' } };
  const turnEnd = { type: 'turn/end', seq: 40, data: { reason: { kind: 'completed' } } };
  const turnError = { type: 'turn/end', seq: 41, data: { reason: { kind: 'error', error: { message: 'x' } } } };
  const job = { type: 'job/settled', seq: 42, data: { label: 'x', status: 'completed' } };
  assert.equal(await notifications.notifyEvent({ sessionId: 'session-a', ev: turnEnd, options: { config: cfg } }), null);
  assert.equal(await notifications.notifyEvent({ sessionId: 'session-a', ev: turnError, options: { config: cfg } }), null);
  assert.equal(await notifications.notifyEvent({ sessionId: 'session-a', ev: job, options: { config: cfg } }), null);
  assert.equal(sent().length, 0);
  assert.deepEqual(notifications.rules({ cfgBridge: {} }), { turnEnd: true, turnError: true, job: true, toolError: false });
});

test('события: ошибка инструмента — только при NOTIFY_TOOL_ERRORS', async () => {
  bind(42, 7, 'session-a');
  const ev = { type: 'tool/result', seq: 50, data: { error: { code: 'E_TOOL' } } };
  assert.equal(await notifications.notifyEvent({ sessionId: 'session-a', ev }), null);
  const on = { cfgBridge: { NOTIFY_TOOL_ERRORS: '1' } };
  await notifications.notifyEvent({ sessionId: 'session-a', ev, options: { config: on } });
  assert.match(sent()[0].text, /⚠️ Ошибка инструмента: E_TOOL/);
});

// --- POST /notify ------------------------------------------------------------

test('/notify: доставляет в тему сессии и отвечает 200', async () => {
  bind(42, 7, 'session-a');
  const res = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-a', kind: 'job', text: 'бэкап готов', dedupeKey: 'job:1' }), res);
  assert.equal(res.state.status, 200);
  assert.deepEqual(JSON.parse(res.state.body), { ok: true, skipped: false, fallback: false });
  assert.equal(sent()[0].text, 'бэкап готов');
});

test('/notify: тот же dedupeKey — skipped, второй строки нет', async () => {
  bind(42, 7, 'session-a');
  const payload = { sessionId: 'session-a', text: 'дубль', dedupeKey: 'k:1' };
  await notifications.handleNotifyRequest(fakeRequest(payload), fakeResponse());
  const res = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest(payload), res);
  assert.deepEqual(JSON.parse(res.state.body), { ok: true, skipped: true, fallback: false });
  assert.equal(sent().length, 1);
});

test('/notify: без текста — 400, битый JSON — 400', async () => {
  const res = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-a' }), res);
  assert.equal(res.state.status, 400);
  assert.match(JSON.parse(res.state.body).error, /text/);

  const broken = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest('{не json'), broken);
  assert.equal(broken.state.status, 400);
  assert.equal(sent().length, 0);
});

test('/notify: неизвестная сессия — запасной путь в «Алерты»', async () => {
  const res = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-нет', text: 'конец хода' }), res);
  assert.deepEqual(JSON.parse(res.state.body), { ok: true, skipped: false, fallback: true });
  assert.deepEqual(alerts, ['конец хода']);
});

test('/notify: без dedupeKey два разных уведомления не глушат друг друга', async () => {
  bind(42, 7, 'session-a');
  await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-a', text: 'первое' }), fakeResponse());
  const res = fakeResponse();
  await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-a', text: 'второе' }), res);
  assert.deepEqual(JSON.parse(res.state.body), { ok: true, skipped: false, fallback: false });
  assert.deepEqual(sent().map((m) => m.text), ['первое', 'второе']);
});

test('уведомления: сбой доставки не закрепляет ключ — повтор уходит', async () => {
  bind(42, 7, 'session-a');
  telegramBroken = true;
  const failed = await notifications.notify({ sessionId: 'session-a', text: 'срочно', dedupeKey: 'e:1' });
  assert.equal(failed.ok, false);
  assert.equal(notifications.stats().failed, 1);

  telegramBroken = false;
  const retry = await notifications.notify({ sessionId: 'session-a', text: 'срочно', dedupeKey: 'e:1' });
  assert.deepEqual(retry, { ok: true });
  assert.equal(notifications.stats().delivered, 1);
});

// --- проводка в watcher'ах ---------------------------------------------------

function event(seq, type, data, time) {
  return { type: 'event', event: { type, seq, data, time } };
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

async function setup(t) {
  unbindAll();
  const api = makeApi();
  const seen = [];
  const w = createWatchers({
    getApi: async () => api,
    send: async () => ({ ok: true }),
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async () => {},
    notifyEvent: async (input) => { seen.push(input); return { ok: true }; },
  });
  t.after(() => w.stopAll());
  bind(42, 7, 'session-a');
  w.sync();
  await waitFor(() => api.handler);
  return { api, w, seen };
}

test('watchers: ход из веба — уведомление с шагами и превью', async (t) => {
  const { api, seen } = await setup(t);
  api.handler(event(11, 'turn/start', { turn: 1 }, Date.now() - 4000));
  api.handler(event(12, 'tool/call', { name: 'bash', step: 1 }));
  api.handler(event(13, 'tool/call', { name: 'bash', step: 2 }));
  api.handler(event(14, 'assistant/message', { id: 'a14', message: { content: [{ type: 'text', text: 'сделал' }] } }));
  api.handler(event(15, 'turn/end', { turn: 1, reason: { kind: 'completed' } }));
  await waitFor(() => seen.length === 1);
  assert.equal(seen[0].sessionId, 'session-a');
  assert.equal(seen[0].turn.steps, 2);
  assert.equal(seen[0].turn.lastAssistant, 'сделал');
});

test('watchers: ход из Telegram не порождает уведомления', async (t) => {
  const { api, w, seen } = await setup(t);
  w.setTelegramTurn('session-a', true);
  api.handler(event(11, 'turn/start', { turn: 1 }, Date.now()));
  api.handler(event(12, 'turn/end', { turn: 1, reason: { kind: 'completed' } }));
  await tick(20);
  assert.equal(seen.length, 0, 'ответ на ход из Telegram уже ушёл в тему');
});

test('watchers: job/settled внутри хода молчит, вне хода — уведомление', async (t) => {
  const { api, seen } = await setup(t);
  api.handler(event(11, 'turn/start', { turn: 1 }, Date.now()));
  api.handler(event(12, 'job/settled', { label: 'foreground', status: 'completed' }));
  await tick(20);
  assert.equal(seen.length, 0, 'о фоновом задании внутри хода агент скажет сам');

  api.handler(event(13, 'turn/end', { turn: 1, reason: { kind: 'completed' } }));
  await waitFor(() => seen.length === 1);
  api.handler(event(14, 'job/settled', { label: 'background', status: 'completed' }));
  await waitFor(() => seen.length === 2);
  assert.equal(seen[1].ev.data.label, 'background');
});

// --- маршрут приёмника :8098 -------------------------------------------------

test('приёмник: POST /notify идёт в шину, /health показывает счётчики', async () => {
  bind(42, 7, 'session-router');
  const req = fakeRequest({ sessionId: 'session-router', text: 'из приёмника', dedupeKey: 'router:1' });
  req.method = 'POST';
  req.url = '/notify';
  req.headers = {};
  const res = fakeResponse();
  approvals.routeRequest(req, res);
  await res.done();
  assert.equal(res.state.status, 200);
  assert.deepEqual(JSON.parse(res.state.body), { ok: true, skipped: false, fallback: false });
  assert.equal(sent()[0].text, 'из приёмника');
  assert.equal(typeof approvals.health().notifications.delivered, 'number');
  assert.ok(approvals.health().notifications.delivered >= 1);
});

test('приёмник: неизвестный маршрут — 404, /health отвечает JSON', async () => {
  const notFound = fakeResponse();
  const req = fakeRequest({});
  req.method = 'POST';
  req.url = '/нет-такого';
  req.headers = {};
  approvals.routeRequest(req, notFound);
  await notFound.done();
  assert.equal(notFound.state.status, 404);

  const health = fakeResponse();
  const get = fakeRequest({});
  get.method = 'GET';
  get.url = '/health';
  get.headers = {};
  approvals.routeRequest(get, health);
  await health.done();
  assert.equal(health.state.status, 200);
  assert.equal(JSON.parse(health.state.body).ok, true);
});

// 429 проверяется на уровне уведомлений: Telegram просит подождать — ждём и повторяем.
// У `lib/telegram.send` две попытки на сообщение (HTML, потом plain), поэтому
// `telegram429` в тесте считает именно ответы Bot API, а не сообщения.
test('уведомления: 429 — ждём retry_after и доставляем со второй попытки', async () => {
  bind(42, 7, 'session-a');
  telegram429 = 3;   // HTML + plain первой попытки, затем HTML второй
  const delays = [];
  const result = await notifications.notify({
    sessionId: 'session-a', text: 'важное', dedupeKey: 'r:1',
    delay: async (ms) => { delays.push(ms); },
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(delays, [5000], 'ждём столько, сколько просит Telegram');
  assert.equal(notifications.stats().delivered, 1);
  assert.equal(notifications.stats().failed, 0);
});

test('уведомления: 429 на всех попытках — провал, но ключ освобождён для повтора', async () => {
  bind(42, 7, 'session-a');
  telegram429 = 12;   // 2 сообщения × 2 попытки × (1 + 2 повтора) — лимит не отпускает
  const delays = [];
  const failed = await notifications.notify({
    sessionId: 'session-a', text: 'важное', dedupeKey: 'r:2',
    delay: async (ms) => { delays.push(ms); },
  });
  assert.equal(failed.ok, false, 'после исчерпания повторов это провал доставки');
  assert.equal(delays.length, 2, 'два повтора, дальше сдаёмся');
  assert.equal(notifications.stats().failed, 1);

  telegram429 = 0;
  const retry = await notifications.notify({ sessionId: 'session-a', text: 'важное', dedupeKey: 'r:2', delay: async () => {} });
  assert.deepEqual(retry, { ok: true }, 'ключ снят — повтор уходит');
});

test('«Алерты»: отказ запасного пути — это провал доставки, а не «доставлено»', async () => {
  const before = notifications.stats().failed;
  const saved = alertsModule.postAlert;
  alertsModule.postAlert = async () => ({ ok: false, error: 'Too Many Requests: retry after 40' });
  try {
    const res = fakeResponse();
    await notifications.handleNotifyRequest(fakeRequest({ sessionId: 'session-нет-темы', text: 'алерт' }), res);
    // С 1.22.0 тело отказа несёт причину — проверяем поля, а не точное совпадение.
    const body = JSON.parse(res.state.body);
    assert.equal(body.ok, false);
    assert.equal(body.skipped, false);
    assert.equal(body.fallback, true);
    assert.match(body.error, /Too Many Requests/);
    assert.equal(notifications.stats().failed, before + 1, 'счётчик честный: доставки не было');
  } finally { alertsModule.postAlert = saved; }
});
