/**
 * @file test/commands.test.js
 * @role Проверка проводки команд: ответ уходит в чат, роли соблюдаются. Сеть подменена.
 * @uses src/commands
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
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 1, message_thread_id: 1 } }),
    text: async () => '',
  };
};

const { ALLOWED } = require('../src/config');
ALLOWED.push('42');   // чат разрешён только на время теста
const { handleCommand } = require('../src/commands');

test('/help отправляет справку в тот же чат', async () => {
  calls.length = 0;
  await handleCommand('/help', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.chat_id, 42);
  assert.match(sent[0].body.text, /Stratum agent/);
});

test('/stop без задач честно говорит об этом', async () => {
  calls.length = 0;
  await handleCommand('/stop', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.match(sent.at(-1).body.text, /ничего не выполняется/);
});

test('viewer не может перезапускать контейнеры', async () => {
  calls.length = 0;
  await handleCommand('/restart', 'tgbridge', 42, 0, 'viewer');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.match(sent.at(-1).body.text, /только чтение/);
});

test('/web больше не команда: бот советует /help', async () => {
  calls.length = 0;
  await handleCommand('/web', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /Не знаю такую команду/);
});
