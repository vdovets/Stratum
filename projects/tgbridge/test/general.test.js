/**
 * @file test/general.test.js
 * @role Тесты автопривязки #General (threadId 0): T-120…T-123, идемпотентность при
 *       повторе и гонке, пропуск чата без тем, /bindings, /open, /unbind, reconcile.
 * @uses src/features/general, src/features/bindings, src/features/reconcile, src/commands, src/tasks
 * @invariants Сеть подменена: fetch и watcher-менеджер фейковые, состояние — во временном файле.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-general-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.WORKDIR = '/workspace';

const test = require('node:test');
const assert = require('node:assert/strict');

// watchers.sync() поднимает реальные подписки; в этом файле он не нужен, а сеть запрещена.
const watchersPath = require.resolve('../src/features/watchers');
const watcherSyncs = [];
require.cache[watchersPath] = {
  id: watchersPath, filename: watchersPath, loaded: true,
  exports: { sync: () => { watcherSyncs.push(Date.now()); return { watchers: 0, targets: 0 }; } },
};

const bindings = require('../src/features/bindings');
const { createGeneralBinder } = require('../src/features/general');
const { createReconciler } = require('../src/features/reconcile');
const { bindSessionToTopic } = require('../src/commands');
const tasks = require('../src/tasks');

const CHAT = -1001;

function reset() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
  watcherSyncs.length = 0;
}

function makeBinder({ forum = true, sessionId = 'session-general-1', failCreate = '' } = {}) {
  const created = [];
  const logged = [];
  const binder = createGeneralBinder({
    isForum: async (chatId) => (typeof forum === 'function' ? forum(chatId) : forum),
    createSession: async ({ cwd }) => {
      created.push({ cwd });
      if (failCreate) throw new Error(failCreate);
      return sessionId;
    },
    log: { log: (m) => logged.push(String(m)), error: (m) => logged.push('ERR ' + String(m)) },
  });
  return { binder, created, logged };
}

function session(id, title, cwd = '/workspace') {
  return { sessionId: id, cwd, projections: { values: { title } } };
}

test('T-120: чистое состояние — старт создаёт сессию и привязку chat:0', async () => {
  reset();
  const { binder, created, logged } = makeBinder();

  const res = await binder.ensure([CHAT]);

  assert.equal(created.length, 1, 'сессия создаётся один раз');
  assert.equal(created[0].cwd, '/workspace', 'сессия в рабочей папке');
  const b = bindings.get(CHAT, 0);
  assert.ok(b, 'в state.bindings появился chat:0');
  assert.equal(b.sessionId, 'session-general-1');
  assert.equal(b.status, 'active');
  assert.equal(b.primary, true);
  assert.equal(b.title, 'workspace · General');
  assert.equal(b.topicName, '', 'у General нет названия темы — не подписываем');
  assert.equal(b.area, '/workspace');
  assert.deepEqual(res.created.map((c) => c.chatId), [CHAT]);
  // Watcher General'а работает как у любой темы: цель — chat:0.
  assert.deepEqual(bindings.activeTargets('session-general-1'), [`${CHAT}:0`]);
  assert.equal(logged.length, 1, 'ровно одна строка в лог');
  assert.match(logged[0], /general: сессия session-general-1 создана и привязана к General/);
});

test('T-121: повторный старт не создаёт вторую сессию и не перепривязывает', async () => {
  reset();
  const first = makeBinder({ sessionId: 'session-general-1' });
  await first.binder.ensure([CHAT]);

  const second = makeBinder({ sessionId: 'session-general-2' });
  const res = await second.binder.ensure([CHAT]);

  assert.equal(second.created.length, 0, 'вторая сессия не создаётся');
  assert.equal(bindings.get(CHAT, 0).sessionId, 'session-general-1', 'привязка та же');
  assert.equal(second.logged.length, 0, 'повторный старт молчит');
  assert.deepEqual(res.skipped.map((s) => s.reason), ['exists']);
  assert.equal(bindings.list().filter((b) => b.threadId === 0).length, 1, 'запись одна');
});

test('T-120: гонка старта и сообщения не создаёт две привязки', async () => {
  reset();
  const { binder, created } = makeBinder();

  await Promise.all([binder.ensure([CHAT]), binder.ensure([CHAT])]);

  assert.equal(created.length, 1, 'создание под одним замком');
  assert.equal(bindings.list().filter((b) => b.threadId === 0).length, 1);
});

test('T-120/5: чат без тем — привязки нет, сессия не создаётся', async () => {
  reset();
  const { binder, created, logged } = makeBinder({ forum: false });

  const res = await binder.ensure([CHAT]);

  assert.equal(created.length, 0);
  assert.equal(bindings.get(CHAT, 0), null);
  assert.deepEqual(res.skipped.map((s) => s.reason), ['no-topics']);
  assert.equal(logged.length, 0, 'молча: обычная группа — не наша модель');
});

test('T-120: сбой создания не оставляет pending-мусор и пишет причину', async () => {
  reset();
  const { binder, logged } = makeBinder({ failCreate: 'api недоступен' });

  const res = await binder.ensure([CHAT]);

  assert.equal(bindings.get(CHAT, 0), null, 'недоделанная запись не появилась');
  assert.deepEqual(res.skipped.map((s) => s.reason), ['error']);
  assert.match(logged.join(' '), /general: General не привязан.*api недоступен/);
});

test('T-123: /unbind снимает привязку, следующее сообщение привязывает снова', async () => {
  reset();
  const { binder } = makeBinder({ sessionId: 'session-general-1' });
  await binder.ensure([CHAT]);

  bindings.unbind(CHAT, 0);
  assert.equal(bindings.get(CHAT, 0), null);

  // Следующее сообщение в General: ход идёт (транспорт подменён) и привязывает новую сессию.
  const realFetch = globalThis.fetch;
  let seq = 0;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ ok: true, result: { message_id: ++seq, message_thread_id: 0 } }),
  });
  try {
    tasks.setTurnRunner(async () => ({ sid: 'session-general-2', text: 'ответ' }));
    await tasks.execute(CHAT, 0, 'привет');
  } finally {
    tasks.setTurnRunner(null);
    globalThis.fetch = realFetch;
  }

  const b = bindings.get(CHAT, 0);
  assert.ok(b, 'привязка chat:0 появилась снова');
  assert.equal(b.sessionId, 'session-general-2');
  assert.equal(b.status, 'active');
});

test('reconcile не перепривязывает General и не переименовывает (нечего)', async () => {
  reset();
  const { binder } = makeBinder({ sessionId: 'session-general-1' });
  await binder.ensure([CHAT]);

  const edits = [];
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-general-1', 'workspace · General')],
    archived: async () => [],
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async (payload) => { edits.push(payload); return { ok: true }; },
    log: { error() {}, warn() {} },
  });

  const summary = await reconciler.reconcileOnce();

  assert.equal(summary.checked, 1);
  assert.equal(summary.active, 1);
  assert.equal(summary.stale, 0);
  assert.equal(edits.length, 0, 'editForumTopic для General не зовём');
  assert.equal(bindings.list().filter((b) => b.threadId === 0).length, 1, 'дубля нет');
  assert.equal(bindings.get(CHAT, 0).sessionId, 'session-general-1');
});

test('полигон: /open в General привязывает сессию к chat:0 и тему не переименовывает', async () => {
  reset();
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { ok: true, json: async () => ({ ok: true, result: true }) };
  };
  try {
    const res = await bindSessionToTopic(CHAT, 0, {
      id: 'session-open-1', title: 'Из веба', cwd: '/workspace/projects/crypto',
    });

    assert.equal(res.ok, true);
    const b = bindings.get(CHAT, 0);
    assert.equal(b.sessionId, 'session-open-1', '/open в General пишет в chat:0');
    assert.equal(b.title, 'Из веба');
    assert.equal(res.topicName, 'crypto · Из веба', 'имя для ответа строим, но темы у General нет');
    assert.equal(calls.filter((u) => /editForumTopic/.test(u)).length, 0, 'переименования не было');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('/bindings показывает General обычной строкой привязки', async () => {
  reset();
  const { binder } = makeBinder({ sessionId: 'session-general-1' });
  await binder.ensure([CHAT]);

  const realFetch = globalThis.fetch;
  const texts = [];
  globalThis.fetch = async (url, options) => {
    if (/sendMessage/.test(String(url))) {
      const body = JSON.parse(String(options.body));
      texts.push(String(body.text || ''));
    }
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  try {
    const { handleCommand } = require('../src/commands');
    await handleCommand('/bindings', '', CHAT, 0, 'owner');
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    globalThis.fetch = realFetch;
  }

  const body = texts.join('\n');
  assert.match(body, /Привязки этого чата/);
  assert.match(body, /➡️ General — workspace · General/);
  assert.match(body, /активна · primary · general-1/, 'короткий id сессии виден');
});

test('вход в группу: my_chat_member привязывает General, чужой чат — нет', async () => {
  reset();
  const config = require('../src/config');
  config.ALLOWED.push(String(CHAT));

  // Клиент DSH подменён до загрузки обработчика: настоящий пошёл бы за токеном и в сеть.
  const clientPath = require.resolve('../src/dsh/client');
  const realClient = require.cache[clientPath];
  require.cache[clientPath] = {
    id: clientPath, filename: clientPath, loaded: true,
    exports: { getApi: async () => ({ createSession: async () => ({ sessionId: 'session-join-1' }) }) },
  };
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, options) => {
    asked.push(JSON.parse(String(options && options.body)));
    return { ok: true, json: async () => ({ ok: true, result: { is_forum: true } }) };
  };
  try {
    const { handleChatMember } = require('../src/handlers');
    // Чужой чат: бота позвали в другую группу — сессии там не будет.
    await handleChatMember({ chat: { id: -2002 }, new_chat_member: { status: 'member' } });
    assert.equal(bindings.get(-2002, 0), null, 'чужой чат не трогаем');
    assert.equal(asked.length, 0, 'и Telegram о нём не спрашиваем');

    // Уход из группы и личка — не повод создавать сессию.
    await handleChatMember({ chat: { id: CHAT }, new_chat_member: { status: 'left' } });
    await handleChatMember({ chat: { id: 6014 }, new_chat_member: { status: 'member' } });
    assert.equal(asked.length, 0);

    // Вход в разрешённую группу с темами: General получает сессию.
    await handleChatMember({ chat: { id: CHAT }, new_chat_member: { status: 'administrator' } });
    const b = bindings.get(CHAT, 0);
    assert.ok(b, 'привязка chat:0 создана при входе в группу');
    assert.equal(b.sessionId, 'session-join-1');
    assert.equal(asked.length, 1, 'один getChat — проверка, что темы включены');
  } finally {
    globalThis.fetch = realFetch;
    if (realClient) require.cache[clientPath] = realClient; else delete require.cache[clientPath];
  }
});
