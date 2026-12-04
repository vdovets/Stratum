/**
 * @file test/vet.test.js
 * @role /vet: ставит агенту задачу проверить плагин через plugin_vet, мусор не принимает,
 *       viewer не жжёт ход. Задачи и Telegram подменены.
 * @uses src/commands
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.ALLOWED_CHATS = '42';
process.env.BRIDGE_STATE_FILE = require('node:path').join(require('node:os').tmpdir(), 'bridge-vet-state.json');

const test = require('node:test');
const assert = require('node:assert/strict');

// tasks.schedule — единственное, что нужно /vet; остальные задачи не трогаем.
const tasksPath = require.resolve('../src/tasks');
const scheduled = [];
require.cache[tasksPath] = {
  id: tasksPath, filename: tasksPath, loaded: true,
  exports: {
    schedule: (chatId, threadId, text) => { scheduled.push({ chatId, threadId, text }); return { queued: true }; },
    stopTurn: async () => ({ stopped: false }),
  },
};

const sent = [];
global.fetch = async (url, opts) => {
  const body = opts && opts.body ? JSON.parse(opts.body) : null;
  sent.push({ url: String(url), body });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }), text: async () => '' };
};

const { ALLOWED, USER_ROLES } = require('../src/config');
ALLOWED.push('42');
USER_ROLES.set('43', 'viewer');
const { handleCommand } = require('../src/commands');

test('/vet без аргумента — подсказка, ход не ставится', async () => {
  scheduled.length = 0;
  await handleCommand('/vet', '', 42, 0, 'owner');
  assert.equal(scheduled.length, 0);
});

test('/vet <пакет> ставит задачу агенту с plugin_vet', async () => {
  scheduled.length = 0;
  await handleCommand('/vet', 'dsh-notifier', 42, 0, 'owner');
  assert.equal(scheduled.length, 1);
  assert.match(scheduled[0].text, /plugin_vet/);
  assert.match(scheduled[0].text, /dsh-notifier/);
  assert.match(scheduled[0].text, /не устанавливай/i);
});

test('/vet с мусором в имени — отказ без задачи', async () => {
  scheduled.length = 0;
  await handleCommand('/vet', 'dsh-notifier; rm -rf /', 42, 0, 'owner');
  assert.equal(scheduled.length, 0);
});

test('viewer не может звать /vet', async () => {
  scheduled.length = 0;
  await handleCommand('/vet', 'dsh-notifier', 42, 0, 'viewer');
  assert.equal(scheduled.length, 0);
});
