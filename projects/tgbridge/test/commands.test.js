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

// /reconcile проверяется без DSH: подменяем reconcileOnce управляемым фейком
// до загрузки commands (как это делает полигон для клиента DSH). Сводку берём
// из настоящего модуля — иначе тест сравнивал бы текст сам с собой.
const realReconcile = require('../src/features/reconcile');
const realSummaryText = realReconcile.summaryText;
const reconcilePath = require.resolve('../src/features/reconcile');
let reconcileImpl = async () => ({ checked: 0, active: 0, stale: 0, renamed: 0, dropped: 0 });
require.cache[reconcilePath] = {
  id: reconcilePath, filename: reconcilePath, loaded: true,
  exports: { reconcileOnce: (...args) => reconcileImpl(...args), summaryText: realSummaryText },
};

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

test('/reconcile: успешная сверка отдаёт сводку как у кнопки «Сверить»', async () => {
  reconcileImpl = async () => ({ checked: 3, active: 2, stale: 1, revived: 0, renamed: 1, orphan: 0, dropped: 0 });
  calls.length = 0;
  await handleCommand('/reconcile', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.chat_id, 42);
  assert.equal(sent[0].body.text,
    '🔄 Сверка: проверено 3, активных 2, stale 1, переименовано 1, тем удалено 0, закрыто 0, открыто 0, отложено 0');
});

test('/reconcile: ошибка reconcileOnce не роняет обработчик', async () => {
  reconcileImpl = async () => { throw new Error('DSH недоступен'); };
  calls.length = 0;
  await handleCommand('/reconcile', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.text, 'Не смог сверить: DSH недоступен');
});
