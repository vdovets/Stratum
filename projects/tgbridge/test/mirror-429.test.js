/**
 * @file test/mirror-429.test.js
 * @role Повтор доставки зеркала при 429: ждём retry_after и пробуем снова, вместо потери сообщения.
 * @uses src/features/watchers
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { retryAfterSeconds, deliverWithRetry } = require('../src/features/watchers');

test('retryAfterSeconds: берёт задержку из description и из parameters', () => {
  assert.equal(retryAfterSeconds({ description: 'Too Many Requests: retry after 16' }), 16);
  assert.equal(retryAfterSeconds({ parameters: { retry_after: 7 } }), 7);
  assert.equal(retryAfterSeconds({ description: 'Bad Request' }), 0);
  assert.equal(retryAfterSeconds({ error: 'fetch failed' }), 0);
});

test('deliverWithRetry: 429 с retry_after — ждёт и повторяет, сообщение доставлено', async () => {
  const delays = [];
  const calls = [];
  const replies = [
    { ok: false, error_code: 429, description: 'Too Many Requests: retry after 2', parameters: { retry_after: 2 } },
    { ok: true, result: { message_id: 10 } },
  ];
  const result = await deliverWithRetry({
    send: async () => { calls.push(1); return replies.shift(); },
    chatId: 1, threadId: 2, text: 'hi',
    delay: async (ms) => { delays.push(ms); },
    log: { log() {} },
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [2000]);
  assert.equal(result.ok, true);
});

test('deliverWithRetry: без retry_after не ждёт и не повторяет', async () => {
  const calls = [];
  const result = await deliverWithRetry({
    send: async () => { calls.push(1); return { ok: false, description: 'Forbidden' }; },
    chatId: 1, threadId: 2, text: 'hi',
    delay: async () => { throw new Error('не должно ждать'); },
  });
  assert.equal(calls.length, 1);
  assert.equal(result.ok, false);
});

test('deliverWithRetry: не больше двух повторов и пауза не длиннее maxWaitMs', async () => {
  const delays = [];
  let n = 0;
  const result = await deliverWithRetry({
    send: async () => { n += 1; return { ok: false, description: 'retry after 99' }; },
    chatId: 1, threadId: 2, text: 'hi',
    delay: async (ms) => { delays.push(ms); },
    maxRetries: 1, maxWaitMs: 5000,
  });
  assert.equal(n, 2);
  assert.deepEqual(delays, [5000]);
  assert.equal(result.ok, false);
});
