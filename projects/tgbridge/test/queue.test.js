/**
 * @file test/queue.test.js
 * @role Проверка очереди и занятости: один ход на тему, позиция, старт из очереди, /queue, /stop.
 * @uses src/tasks, src/handlers, src/commands, src/features/queue, src/dsh/transport-api
 */
'use strict';
const path = require('node:path');
const os = require('node:os');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = path.join(os.tmpdir(), `tgbridge-queue-${process.pid}.json`);

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 1, message_thread_id: 1 } }),
    text: async () => '',
  };
};

const queue = require('../src/features/queue');
const runtime = require('../src/runtime');
const transportApi = require('../src/dsh/transport-api');
const tasks = require('../src/tasks');
const { ALLOWED } = require('../src/config');
ALLOWED.push('42');   // ALLOWED_CHATS читается только из файла секретов; чат разрешаем на время теста
const { handleMessage } = require('../src/handlers');
const { handleCommand } = require('../src/commands');

const sent = () => calls.filter((c) => c.url.includes('/sendMessage'));
const texts = () => sent().map((c) => c.body.text);
const lastText = () => { const t = texts(); return t.length ? t[t.length - 1] : ''; };
const msg = (text, threadId) => ({ chat: { id: 42 }, from: { id: 42 }, message_thread_id: threadId, text });

async function waitFor(check, ms = 2000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('waitFor: не дождались условия');
    await new Promise((r) => setTimeout(r, 5));
  }
}

beforeEach(() => {
  runtime.turns.clear();
  runtime.queue.length = 0;
  runtime.counters.active = 0;
  runtime.running.clear();
  transportApi.apiStops.clear();
  tasks.setTurnRunner(null);
  calls.length = 0;
});

test('очередь: сообщение в занятую тему встаёт в очередь с позицией и не выполняется', async () => {
  let ran = 0;
  tasks.setTurnRunner(async () => { ran++; return { text: 'ок' }; });
  queue.beginTurn('42:7', { chatId: 42, threadId: 7, text: 'долгий ход' });

  await handleMessage(msg('вторая задача', 7));
  await handleMessage(msg('третья задача', 7));

  const t = texts();
  assert.match(t[0], /🕒 В очереди: 1/);
  assert.match(t[0], /Агент занят текущим ходом этой темы/);
  assert.match(t[1], /🕒 В очереди: 2/);
  assert.equal(ran, 0, 'поставленная в очередь задача не должна запускаться');
  assert.equal(queue.queuedCount(), 2);
});

test('очередь: два сообщения одной темы не идут одновременно, старт из очереди объявлен', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  let concurrent = 0, maxConcurrent = 0;
  const seen = [];
  tasks.setTurnRunner(async ({ text }) => {
    seen.push(text);
    concurrent++;
    maxConcurrent = Math.max(maxConcurrent, concurrent);
    await gate;
    concurrent--;
    return { text: 'готово' };
  });

  const first = tasks.schedule(42, 7, 'первая задача');
  // Ход занял тему синхронно, до первого await — иначе два сообщения стартовали бы вместе.
  assert.equal(queue.busy('42:7'), true);
  await tasks.schedule(42, 7, 'вторая задача');

  assert.deepEqual(seen, ['первая задача']);
  assert.match(texts().find((x) => /В очереди/.test(x)) || '', /В очереди: 1/);

  release();
  await first;
  await waitFor(() => seen.length === 2 && queue.queuedCount() === 0);

  assert.deepEqual(seen, ['первая задача', 'вторая задача']);
  assert.equal(maxConcurrent, 1, 'в одной теме не должно быть параллельных ходов');
  assert.ok(texts().some((x) => /▶️ Начинаю: «вторая задача»/.test(x)), 'старт из очереди объявляется');
  assert.equal(queue.busy('42:7'), false, 'после хода тема свободна');
});

test('очередь: занятая тема не блокирует задачи других тем', async () => {
  tasks.setTurnRunner(async () => ({ text: 'ок' }));
  queue.beginTurn('42:1', { chatId: 42, threadId: 1, text: 'ход в первой теме' });
  queue.enqueue({ chatId: 42, threadId: 1, text: 'ждёт своей темы' });
  queue.enqueue({ chatId: 42, threadId: 2, text: 'свободная тема' });

  const started = tasks.drain();
  assert.equal(started.length, 1, 'запускается только задача свободной темы');
  assert.equal(queue.busy('42:2'), true, 'слот занят синхронно, до первого await');
  await Promise.all(started);

  assert.equal(queue.queuedCount(), 1, 'задача занятой темы осталась в очереди');
  assert.equal(queue.busy('42:1'), true);

  queue.endTurn('42:1');
  const rest = tasks.drain();
  assert.equal(queue.queuedCount(), 0);
  await Promise.all(rest);
});

test('/queue: показывает занятость темы, очередь агента и очередь бота', async () => {
  queue.beginTurn('42:7', { chatId: 42, threadId: 7, text: 'сборка отчёта' });
  queue.enqueue({ chatId: 42, threadId: 7, text: 'потом проверь бэкапы' });

  await handleCommand('/queue', '', 42, 7, 'owner');

  const t = lastText();
  assert.match(t, /Эта тема: ▶️ агент занят/);
  assert.match(t, /сборка отчёта/);
  assert.match(t, /Очередь агента DSH: в этой теме ещё нет сессии/);
  assert.match(t, /Очередь бота: 1 · выполняется: 0 из 2/);
  assert.match(t, /1\. #7 — «потом проверь бэкапы» — ждёт/);
  assert.match(t, /\/stop/);
});

test('/queue: состояние агента DSH попадает в экран, когда API его отдал', () => {
  const text = queue.statusText({ chatId: 42, threadId: 9, hasSession: true, agent: {
    running: true,
    queue: [{ content: [{ type: 'text', text: 'ход из веба' }], placement: 'queue' }],
    pendingInput: ['answer'],
  } });
  assert.match(text, /Эта тема: ▶️ агент занят — ход идёт из веба/);
  assert.match(text, /Очередь агента DSH: 1 · агент работает/);
  assert.match(text, /ход из веба \(queue\)/);
  assert.match(text, /ждёт ответа: answer/);
});

test('/stop: отменяет ход и снимает задачи темы из очереди', async () => {
  let stops = 0;
  transportApi.apiStops.set('42:7', async () => { stops++; });
  queue.beginTurn('42:7', { chatId: 42, threadId: 7, text: 'ход' });
  queue.enqueue({ chatId: 42, threadId: 7, text: 'ожидающая' });
  queue.enqueue({ chatId: 42, threadId: 8, text: 'чужая тема' });

  await handleCommand('/stop', '', 42, 7, 'owner');

  assert.equal(stops, 1, 'ход отменяется через API, а не убийством процесса');
  assert.equal(queue.queuedCount(), 1, 'снимаются только задачи этой темы');
  assert.match(lastText(), /Отменил текущий ход и убрал из очереди: 1/);
});

test('/stop: снимает очередь темы, даже если ход не шёл', async () => {
  queue.enqueue({ chatId: 42, threadId: 7, text: 'ожидающая' });
  await handleCommand('/stop', '', 42, 7, 'owner');
  assert.match(lastText(), /Сейчас ничего не выполняется, но убрал из очереди: 1/);
  assert.equal(queue.queuedCount(), 0);
});

test('очередь: при лимите параллельных задача ждёт слот', async () => {
  runtime.counters.active = 2;
  queue.beginTurn('42:1', { chatId: 42, threadId: 1, text: 'a' });
  queue.beginTurn('42:2', { chatId: 42, threadId: 2, text: 'b' });

  await handleMessage(msg('третья тема', 3));

  assert.match(lastText(), /🕒 В очереди: 1/);
  assert.match(lastText(), /выполняется 2 из 2/);
  assert.equal(queue.queuedCount(), 1);
});
