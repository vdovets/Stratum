/**
 * @file test/handlers.test.js
 * @role Проверка входящих сообщений: /id отвечает до белого списка, чужой не получает доступа.
 * @uses src/handlers
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }), text: async () => '' };
};

const { ALLOWED } = require('../src/config');
ALLOWED.push('42');   // чат разрешён только на время теста
const { handleMessage } = require('../src/handlers');

const msg = (text, fromId = 42) => ({ chat: { id: 42 }, from: { id: fromId }, text });

test('/id отвечает даже незнакомому', async () => {
  calls.length = 0;
  await handleMessage(msg('/id', 777));
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /777/);
});

test('T-216: syncFailureText различает лимит 429, права и прочее', () => {
  const { syncFailureText } = require('../src/handlers');
  assert.match(syncFailureText(['Too Many Requests: retry after 30']), /частот|лимит/i);
  assert.match(syncFailureText(['Bad Request: CHAT_ADMIN_REQUIRED']), /права/i);
  assert.match(syncFailureText(['???']), /лог/);
});

test('чужой в разрешённом чате не получает ответа', async () => {
  calls.length = 0;
  await handleMessage({ ...msg('привет', 777), chat: { id: 42 } });
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /Нет доступа/);
});
