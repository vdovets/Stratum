/**
 * @file test/topic-notice.test.js
 * @role Строка в General о карточке, ждущей ответа в другой теме (долг P2):
 *   ссылка на сообщение в теме, адрес General, отказ из самой General.
 * @uses src/features/topic-notice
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

const CHAT = -1001234567890;
const { postCardNotice, messageLink } = require('../src/features/topic-notice');

test('ссылка на карточку: чат/тема/сообщение, как у Telegram в темах', () => {
  assert.equal(messageLink(CHAT, 21, 77), 'https://t.me/c/1234567890/21/77');
  assert.equal(messageLink(CHAT, 0, 77), 'https://t.me/c/1234567890/77', 'General — без темы');
  assert.equal(messageLink(CHAT, 21, null), '');
  assert.equal(messageLink(42, 21, 77), '', 'личка числовой ссылки не имеет');
});

test('карточка в теме — строка уходит в General со ссылкой на неё', async () => {
  calls.length = 0;
  const res = await postCardNotice({
    chatId: CHAT, threadId: 21,
    text: '🔔 Вопрос ждёт ответа в теме «Триплекс».', messageId: 77,
  });
  assert.equal(res.ok, true);
  const sent = calls.find((c) => c.method === 'sendMessage');
  assert.ok(sent, 'должно уйти одно сообщение');
  assert.equal(sent.body.chat_id, CHAT);
  assert.equal(sent.body.message_thread_id, undefined, 'строка идёт в General (threadId 0)');
  assert.match(sent.body.text, /ждёт ответа в теме «Триплекс»/);
  assert.match(sent.body.text, /https:\/\/t\.me\/c\/1234567890\/21\/77/);
  assert.equal(sent.body.reply_markup.inline_keyboard[0][0].url, 'https://t.me/c/1234567890/21/77');
});

test('строка уходит и когда привязку General сняли через /unbind', async () => {
  calls.length = 0;
  // Случай: General существует как тема Telegram, а записи привязки для него нет.
  const res = await postCardNotice({ chatId: CHAT, threadId: 21, text: '🔔', messageId: 5 });
  assert.equal(res.ok, true);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
});

test('карточка уже в General — второй строки нет', async () => {
  calls.length = 0;
  const res = await postCardNotice({ chatId: CHAT, threadId: 0, text: '🔔', messageId: 5 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'same-topic');
  assert.equal(calls.length, 0);
});
