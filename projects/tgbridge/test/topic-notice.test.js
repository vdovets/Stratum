/**
 * @file test/topic-notice.test.js
 * @role Строка в General о карточке, ждущей ответа в другой теме (долг P2):
 *   адрес General, ссылка на карточку, отказ без General и из самой General.
 * @uses src/features/topic-notice, src/features/bindings
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ method: String(url).split('/').pop(), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 777 } }) };
};

const bindingModel = require('../src/features/bindings');
const { postCardNotice, messageLink } = require('../src/features/topic-notice');

const bindings = [];
bindingModel.list = () => bindings;
// General ищем через модель привязок (get), как в бою.
bindingModel.get = (chatId, threadId) => bindings.find((b) => Number(b.chatId) === Number(chatId)
  && (Number(b.threadId) || 0) === (Number(threadId) || 0)) || null;

test('ссылка на карточку: внутренний id супергруппы', () => {
  assert.equal(messageLink(-1001234567890, 55), 'https://t.me/c/1234567890/55');
  assert.equal(messageLink(-1001234567890, null), '');
  assert.equal(messageLink(42, 55), '');
});

test('есть General — строка уходит туда со ссылкой на карточку', async () => {
  calls.length = 0;
  bindings.length = 0;
  bindings.push({ chatId: -1001234567890, threadId: 0, sessionId: 'general', status: 'active', title: 'General' });
  bindings.push({ chatId: -1001234567890, threadId: 21, sessionId: 's1', status: 'active', title: 'Триплекс' });
  const res = await postCardNotice({
    chatId: -1001234567890, threadId: 21, title: 'Триплекс',
    text: '🔔 Вопрос ждёт ответа в теме «Триплекс».', messageId: 77,
  });
  assert.equal(res.ok, true);
  const sent = calls.find((c) => c.method === 'sendMessage');
  assert.ok(sent, 'должно уйти одно сообщение');
  assert.equal(sent.body.chat_id, -1001234567890);
  assert.equal(sent.body.message_thread_id, undefined, 'строка идёт в General (threadId 0)');
  assert.match(sent.body.text, /ждёт ответа в теме «Триплекс»/);
  assert.match(sent.body.text, /https:\/\/t\.me\/c\/1234567890\/77/);
  assert.equal(sent.body.reply_markup.inline_keyboard[0][0].url, 'https://t.me/c/1234567890/77');
});

test('карточка уже в General — второй строки нет', async () => {
  calls.length = 0;
  bindings.length = 0;
  bindings.push({ chatId: -1001234567890, threadId: 0, sessionId: 'general', status: 'active' });
  const res = await postCardNotice({ chatId: -1001234567890, threadId: 0, text: '🔔', messageId: 5 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'same-topic');
  assert.equal(calls.length, 0);
});

test('в чате нет General — молчим, а не шлём в чужую тему', async () => {
  calls.length = 0;
  bindings.length = 0;
  bindings.push({ chatId: -1001234567890, threadId: 21, sessionId: 's1', status: 'active', title: 'Триплекс' });
  const res = await postCardNotice({ chatId: -1001234567890, threadId: 21, text: '🔔', messageId: 5 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'no-general');
  assert.equal(calls.length, 0);
});
