/**
 * @file test/telegram-429.test.js
 * @role P2-долг 08.12: ответ команды при 429 не теряется — tg() ждёт retry_after
 *       и повторяет вызов; внешний слой (зеркало, уведомления) ждёт сам и не
 *       заставляет транспорт повторять второй раз.
 * @uses src/lib/telegram, src/lib/deliver
 * @invariants Сети нет: fetch подменён, ожидание — фейковым delay из аргументов.
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner';
process.env.ALLOWED_CHATS = '42';
process.env.BRIDGE_STATE_FILE = require('node:path').join(
  require('node:os').tmpdir(), `tgbridge-429-${process.pid}.json`);

const test = require('node:test');
const assert = require('node:assert/strict');

const { tg, send } = require('../src/lib/telegram');
const { retryAfterSeconds, retryCall } = require('../src/lib/deliver');

let replies = [];
const calls = [];

global.fetch = async (url, options = {}) => {
  calls.push({ url: String(url), body: options.body ? JSON.parse(options.body) : null });
  const next = replies.length ? replies.shift() : { ok: true, result: { message_id: 1 } };
  return { ok: true, json: async () => next };
};

function limit(seconds) {
  return {
    ok: false, error_code: 429,
    description: seconds == null ? 'Too Many Requests' : `Too Many Requests: retry after ${seconds}`,
    parameters: seconds == null ? undefined : { retry_after: seconds },
  };
}

function fastWaits() {
  const waits = [];
  return { waits, delay: async (ms) => { waits.push(ms); } };
}

test.beforeEach(() => {
  replies = [];
  calls.length = 0;
});

test('retryAfterSeconds: description, parameters и отсутствие лимита', () => {
  assert.equal(retryAfterSeconds({ description: 'Too Many Requests: retry after 12' }), 12);
  assert.equal(retryAfterSeconds({ parameters: { retry_after: 4 } }), 4);
  assert.equal(retryAfterSeconds({ description: 'Forbidden' }), 0);
  assert.equal(retryAfterSeconds(null), 0);
});

test('tg: 429 → ждём retry_after и повторяем; ответ команды доставлен', async () => {
  const { waits, delay } = fastWaits();
  replies = [limit(2), limit(2), { ok: true, result: { message_id: 77 } }];

  const data = await tg('sendMessage', { chat_id: 42, text: 'Темы' }, { delay });

  assert.equal(data.ok, true, 'после ожидания Telegram ответил ok');
  assert.equal(data.result.message_id, 77);
  assert.equal(calls.length, 3, 'две попытки по лимиту и успешная');
  assert.deepEqual(waits, [2000, 2000], 'ждём столько, сколько просит Telegram');
});

test('tg: лимит не отпускает — конечное число повторов и честный ok=false', async () => {
  const { waits, delay } = fastWaits();
  replies = [limit(1), limit(1), limit(1), limit(1)];

  const data = await tg('sendMessage', { chat_id: 42, text: 'Темы' }, { delay });

  assert.equal(data.ok, false);
  assert.equal(calls.length, 3, 'одна попытка и два повтора — по умолчанию');
  assert.deepEqual(waits, [1000, 1000]);
});

test('tg: retry_after не пришёл — не ждём и не повторяем', async () => {
  const { waits, delay } = fastWaits();
  replies = [limit(null)];

  const data = await tg('sendMessage', { chat_id: 42, text: 'Темы' }, { delay });

  assert.equal(data.ok, false);
  assert.equal(calls.length, 1, 'без retry_after повтор бессмысленен');
  assert.deepEqual(waits, []);
});

test('tg: retry: false — внешний слой (зеркало, уведомления) ждёт сам', async () => {
  const { waits, delay } = fastWaits();
  replies = [limit(2), { ok: true, result: { message_id: 1 } }];

  const data = await tg('sendMessage', { chat_id: 42, text: 'x' }, { retry: false, delay });

  assert.equal(data.ok, false, 'транспорт не повторяет — повтор делает deliverWithRetry');
  assert.equal(calls.length, 1);
  assert.deepEqual(waits, []);
});

test('send: ответ на команду тоже переживает 429, а не выглядит как молчание', async () => {
  const { waits, delay } = fastWaits();
  replies = [limit(3), { ok: true, result: { message_id: 90 } }];

  const result = await send(42, 321, '🗂 Папки тем', false, { delay });

  assert.equal(result.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(waits, [3000]);
  assert.ok(calls.every((c) => c.url.endsWith('/sendMessage')), 'только sendMessage, без лишних методов');
});

test('retryCall: ждёт не дольше maxWaitMs и считает только 429', async () => {
  const { waits, delay } = fastWaits();
  let n = 0;
  const result = await retryCall({
    request: async () => { n += 1; return limit(99); },
    delay, maxRetries: 1, maxWaitMs: 5000, label: 'test',
  });
  assert.equal(result.ok, false);
  assert.equal(n, 2);
  assert.deepEqual(waits, [5000], 'потолок ожидания — maxWaitMs');
});
