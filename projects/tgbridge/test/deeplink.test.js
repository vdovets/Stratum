/**
 * @file test/deeplink.test.js
 * @role Ссылки на сессии в вебе и кнопки «🔗» в /sessions: сборка URL, нумерация, проводка.
 * @uses src/lib/deeplink, src/commands
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = require('node:path').join(require('node:os').tmpdir(), 'bridge-deeplink-state.json');

const test = require('node:test');
const assert = require('node:assert/strict');

const { sessionUrl, workspaceUrl, sessionsKeyboard } = require('../src/lib/deeplink');

test('sessionUrl: параметр ?session= без двойного слеша', () => {
  assert.match(sessionUrl('session-abc'), /^https:\/\/[^/]+\/\?session=session-abc$/);
});

test('workspaceUrl: параметр ?workspace=', () => {
  assert.match(workspaceUrl('workspace-1'), /^https:\/\/[^/]+\/\?workspace=workspace-1$/);
});

test('sessionsKeyboard: нумерует кнопки и ограничивает список', () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ id: `session-${i}` }));
  const kb = sessionsKeyboard(list, { limit: 12, perRow: 6 });
  const all = kb.inline_keyboard.flat();
  assert.equal(all.length, 12);
  assert.equal(kb.inline_keyboard.length, 2);
  assert.equal(all[0].text, '🔗 1');
  assert.equal(all[11].url, sessionUrl('session-11'));
  assert.equal(sessionsKeyboard([]), undefined);
});

// /sessions читает журнал /root/.dsh; в тесте подменяем модуль целиком.
const sessionsPath = require.resolve('../src/features/sessions');
require.cache[sessionsPath] = {
  id: sessionsPath, filename: sessionsPath, loaded: true,
  exports: {
    allSessions: () => [
      { id: 'session-abc12345', mtime: Date.now(), title: 'Тест сессии' },
      { id: 'session-def67890', mtime: Date.now(), title: 'Вторая' },
    ],
    unmappedSessions: async () => [],
    autoAreas: () => [],
    autoSyncView: () => '',
    autoSyncCatalog: () => ({ areas: [] }),
    autoSyncOnce: async () => ({}),
  },
};

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 1 } }),
    text: async () => '',
  };
};

const { ALLOWED } = require('../src/config');
ALLOWED.push('42');
const { handleCommand } = require('../src/commands');

test('/sessions: строки нумерованы, кнопки открывают сессии в вебе', async () => {
  calls.length = 0;
  await handleCommand('/sessions', '', 42, 0, 'owner');
  const sent = calls.filter((c) => c.url.includes('/sendMessage')).at(-1);
  assert.match(sent.body.text, /1\. <b>Тест сессии<\/b> \(abc12345\)/);
  assert.match(sent.body.text, /2\. <b>Вторая<\/b> \(def67890\)/);
  const kb = sent.body.reply_markup;
  assert.ok(kb && Array.isArray(kb.inline_keyboard));
  const flat = kb.inline_keyboard.flat();
  assert.equal(flat.length, 2);
  assert.equal(flat[0].url, sessionUrl('session-abc12345'));
  assert.equal(flat[1].url, sessionUrl('session-def67890'));
});
