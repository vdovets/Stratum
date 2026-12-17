/**
 * @file test/waiting.test.js
 * @role Сводка «Ждут ответа»: текст, кнопки-ссылки, правка одного сообщения, закрепление.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
const waiting = require('../src/features/waiting');

test('waitingText: пусто и со строками', () => {
  assert.equal(waiting.waitingText({}), '⏳ Ждут ответа: 0\nНикто не ждёт ответа.');
  const byKey = new Map([['-100123:5', { title: 'Тема А' }]]);
  const text = waiting.waitingText({
    approvals: [{ chatId: -100123, threadId: 5, toolName: 'bash', reason: 'rm', messageId: 7 }],
    questions: [{ chatId: -100123, threadId: 5, step: 1, steps: 3, messageId: 8 }],
    byKey,
  });
  assert.match(text, /Ждут ответа: 2/);
  assert.match(text, /Тема А — bash: rm/);
  assert.match(text, /Тема А — шаг 1 из 3/);
});

test('createWaiting: создаёт сообщение в теме alias inbox, закрепляет, затем правит его', async () => {
  const calls = [];
  const tg = async (method, payload) => { calls.push({ method, payload }); return { ok: true, result: { message_id: 99 } }; };
  const store = { state: {}, save() {} };
  const w = waiting.createWaiting({
    tg, store, target: () => ({ chatId: -100, threadId: 7877 }),
    collect: () => ({ approvals: [], questions: [], byKey: new Map() }),
  });
  const first = await w.refresh();
  assert.equal(first.created, true);
  assert.equal(calls[0].method, 'sendMessage');
  assert.equal(calls[0].payload.message_thread_id, 7877);
  assert.equal(calls[1].method, 'pinChatMessage');
  calls.length = 0;
  await w.refresh();
  assert.equal(calls[0].method, 'editMessageText');
  assert.equal(calls[0].payload.message_id, 99);
});
