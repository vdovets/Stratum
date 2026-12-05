/**
 * @file test/fallback.test.js
 * @role Откат API → headless не создаёт новый чат и не перепривязывает тему.
 *       Долг из передачи 2026-12-05: fallback вызывал runAgent(text, null) и
 *       привязка молча переезжала на другую сессию.
 * @uses src/tasks, src/features/bindings
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-fallback-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner';
process.env.ALLOWED_CHATS = '42';
process.env.BRIDGE_TRANSPORT = 'api';

// Транспорты подменяются через кеш require: тест не ходит в сеть и не запускает dsh.
const apiPath = require.resolve('../src/dsh/transport-api');
const agentCalls = [];
require.cache[apiPath] = {
  id: apiPath, filename: apiPath, loaded: true,
  exports: {
    apiStops: new Map(),
    runViaApi: async () => { throw new Error('ECONNREFUSED: API недоступен'); },
  },
};
const headlessPath = require.resolve('../src/dsh/transport-headless');
require.cache[headlessPath] = {
  id: headlessPath, filename: headlessPath, loaded: true,
  exports: {
    runAgent: async (text, sessionId) => {
      agentCalls.push(sessionId);
      // Сессия создана профилем web — headless её не принимает (так и бывает в бою).
      if (sessionId) return { sid: sessionId, text: '', error: 'session runs under agent preset "web"' };
      return { sid: 'brand-new-chat', text: 'ответ из новой сессии' };
    },
  },
};

// watcher'ы подменяются заглушкой: подписка пошла бы в живой API и держала процесс.
const watchersPath = require.resolve('../src/features/watchers');
const watcherStub = {
  sync: () => ({ watchers: 0, targets: 0 }),
  stopAll: () => {},
  setTelegramTurn: () => {},
  ensureWatcher: () => {},
  addTarget: () => {},
  removeTarget: () => {},
  stats: () => ({}),
};
require.cache[watchersPath] = { id: watchersPath, filename: watchersPath, loaded: true, exports: watcherStub };

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const tasks = require('../src/tasks');
const watchers = require('../src/features/watchers');
assert.equal(watchers, watcherStub, 'watcher-заглушка должна быть активна');

const sent = [];
global.fetch = async (url, opts) => {
  sent.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  // headers.getSetCookie нужен watcher'у: после хода он поднимает подписку на сессию.
  return {
    ok: true,
    headers: { getSetCookie: () => ['dsh=test-cookie'] },
    json: async () => ({ ok: true, result: { message_id: 1 } }),
    text: async () => '',
  };
};

const allTexts = () => sent
  .filter((c) => c.url.includes('/sendMessage') || c.url.includes('/editMessageText'))
  .map((c) => String(c.body && c.body.text || ''));

test('откат на headless не перепривязывает тему к новой сессии', async (t) => {
  t.after(() => { tasks.setTurnRunner(null); });
  tasks.setTurnRunner(null);
  agentCalls.length = 0;
  sent.length = 0;
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-old', title: 'Old' });

  await tasks.execute(42, 7, 'привет');

  assert.deepEqual(agentCalls, ['session-old'], 'headless должен получить сессию темы, а не null');
  assert.equal(bindings.get(42, 7).sessionId, 'session-old', 'привязка не должна переехать на новый чат');
  const answer = allTexts().join('\n');
  assert.match(answer, /профил/i, 'бот должен честно сказать, что контекст сохранить нельзя');
  assert.doesNotMatch(answer, /ответ из новой сессии/, 'новый чат создаваться не должен');
});

test('без привязки откат на headless по-прежнему создаёт новую сессию', async (t) => {
  t.after(() => { tasks.setTurnRunner(null); });
  tasks.setTurnRunner(null);
  agentCalls.length = 0;
  sent.length = 0;
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);

  await tasks.execute(42, 8, 'привет');

  assert.deepEqual(agentCalls, [null], 'новой теме сессию брать неоткуда — null допустим');
  assert.equal(bindings.get(42, 8).sessionId, 'brand-new-chat');
});
