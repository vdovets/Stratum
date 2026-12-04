/**
 * @file test/roles.test.js
 * @role Роли: владелец из ALLOWED_USERS не понижается через state.roles, а выданные
 *       в боте роли (state.roles) работают для остальных id.
 * @uses src/roles, src/store, src/config
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Владелец в настройках + второй человек с ролью viewer.
const OWNER_ID = '60148637';
const VIEWER_ID = '9110540524';
const statePath = path.join(os.tmpdir(), `tgbridge-roles-${process.pid}.json`);
// Состояние стартует с «испорченной» записью: владелец сам себе выдал viewer (инцидент 05.12).
fs.writeFileSync(statePath, JSON.stringify({
  offset: 0,
  threads: {},
  bindings: {},
  roles: { [OWNER_ID]: 'viewer' },
}));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = `${OWNER_ID}:owner,${VIEWER_ID}:viewer`;
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = statePath;

const { test, after } = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }), text: async () => '' };
};

const { state } = require('../src/store');
const { roleOf } = require('../src/roles');
const { handleCommand } = require('../src/commands');

const lastText = () => {
  const sent = calls.filter((c) => c.url.includes('/sendMessage'));
  return sent.length ? sent[sent.length - 1].body.text : '';
};

after(() => {
  try { fs.unlinkSync(statePath); } catch {}
});

test('roles: владелец из ALLOWED_USERS не понижается записью в state.roles', () => {
  assert.equal(roleOf(OWNER_ID), 'owner', 'тест T-03 не должен лишать владельца доступа');
});

test('roles: viewer из настроек остаётся viewer без выданной роли', () => {
  assert.equal(roleOf(VIEWER_ID), 'viewer');
});

test('roles: выданная в боте роль действует для id из настроек', () => {
  state.roles = { ...state.roles, [VIEWER_ID]: 'owner' };
  assert.equal(roleOf(VIEWER_ID), 'owner');
  delete state.roles[VIEWER_ID];
});

test('roles: выданная роль работает и для id вне ALLOWED_USERS', () => {
  state.roles = { ...state.roles, '777': 'viewer' };
  assert.equal(roleOf('777'), 'viewer');
  delete state.roles['777'];
});

test('roles: чужой id без роли — null', () => {
  assert.equal(roleOf('123456789'), null);
  assert.equal(roleOf(''), null);
});

test('roles: /role не понижает владельца из настроек и говорит, почему', async () => {
  state.roles = {};
  await handleCommand('/role', `${OWNER_ID} viewer`, 42, 0, 'owner');
  const text = lastText();
  assert.match(text, /владелец из настроек/, 'бот должен объяснить отказ, а не писать «роль выдана»');
  assert.equal(state.roles[OWNER_ID], undefined, 'запись в state.roles не создаётся');
  assert.equal(roleOf(OWNER_ID), 'owner');
});

test('roles: /role по-прежнему выдаёт viewer другому id и снимает его через off', async () => {
  state.roles = {};
  await handleCommand('/role', `${VIEWER_ID} owner`, 42, 0, 'owner');
  assert.equal(roleOf(VIEWER_ID), 'owner');
  assert.match(lastText(), /Роль owner выдана/);
  await handleCommand('/role', `${VIEWER_ID} off`, 42, 0, 'owner');
  assert.equal(roleOf(VIEWER_ID), 'viewer');
  assert.match(lastText(), /Убрал роль/);
});
