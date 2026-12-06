/**
 * @file test/reconcile.test.js
 * @role Тесты сверки bindings с session/list: B5 (старые id после рестарта), B10 (rename/архив),
 *       возврат stale → active. Сеть подменена.
 * @uses src/features/reconcile, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-reconcile-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const { createReconciler } = require('../src/features/reconcile');

function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

function session(id, title, cwd = '/workspace/projects/crypto') {
  return { sessionId: id, cwd, projections: { values: { title } } };
}

function makeReconciler({ sessions = [], archived = [], renameOk = true, editTopic, clock } = {}) {
  const edits = [];
  const notices = [];
  const warns = [];
  const syncs = [];
  const time = clock || { now: Date.now() };
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => sessions,
    archived: async () => archived,
    watchers: { sync: () => { syncs.push('sync'); } },
    send: async (chatId, threadId, text) => { notices.push({ chatId, threadId, text }); return { ok: true }; },
    editTopic: editTopic || (async (payload) => { edits.push(payload); return { ok: renameOk, description: renameOk ? '' : 'no rights' }; }),
    now: () => (typeof time.now === 'function' ? time.now() : time.now),
    delay: async () => {},
    log: { error() {}, warn: (text) => { warns.push(text); } },
  });
  return { reconciler, edits, notices, warns, syncs, time };
}

test('B5: при старте старые id помечаются stale, watcher им не положен', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-dead', title: 'Старая' });
  bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-live', title: 'Живая', topicName: 'crypto · Живая' });
  const { reconciler, notices, syncs } = makeReconciler({ sessions: [session('session-live', 'Живая')] });

  const summary = await reconciler.reconcileOnce();
  assert.deepEqual(summary, {
    checked: 2, active: 1, stale: 1, revived: 0, renamed: 0, orphan: 0, dropped: 0,
    closed: 0, reopened: 0, waiting: 0, deferred: 0,
  });
  assert.equal(bindings.get(42, 7).status, 'stale');
  assert.equal(bindings.get(42, 8).status, 'active');
  assert.ok(bindings.get(42, 8).checkedAt > 0, 'reconcile отмечает время проверки');
  assert.deepEqual(bindings.activeTargets('session-dead'), []);
  assert.equal(notices.length, 1, 'одно уведомление о stale');
  assert.match(notices[0].text, /stale/);
  assert.deepEqual(syncs, ['sync']);
});

test('B10: переименование сессии обновляет тему один раз и не рвёт привязку', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'Старое имя', area: '/workspace' });
  const clock = { now: Date.now() };
  const { reconciler, edits } = makeReconciler({ sessions: [session('session-a', 'Новое имя')], clock });

  const first = await reconciler.reconcileOnce();
  assert.equal(first.renamed, 1);
  assert.equal(edits.length, 1);
  assert.deepEqual(edits[0], { chat_id: 42, message_thread_id: 7, name: 'crypto · Новое имя' });
  const binding = bindings.get(42, 7);
  assert.equal(binding.title, 'Новое имя');
  assert.equal(binding.topicName, 'crypto · Новое имя');
  assert.equal(binding.status, 'active');

  const skip = await reconciler.reconcileOnce();
  assert.equal(skip.renamed, 0);
  assert.equal(edits.length, 1, 'имя то же — живость темы в это же окно не дёргаем');

  clock.now += 31 * 60 * 1000;
  const later = await reconciler.reconcileOnce();
  assert.equal(later.renamed, 0);
  assert.equal(edits.length, 2, 'через 30 минут — проба живости темы');
});

test('B10: архивированная сессия становится stale с одним уведомлением', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-arch', title: 'Архивная' });
  const { reconciler, notices } = makeReconciler({
    sessions: [session('session-arch', 'Архивная')],
    archived: ['session-arch'],
  });

  const first = await reconciler.reconcileOnce();
  assert.equal(first.stale, 1);
  assert.equal(bindings.get(42, 7).status, 'stale');
  assert.equal(bindings.get(42, 7).lastError, 'archived');
  assert.equal(notices.length, 1);
  assert.match(notices[0].text, /архив/);

  await reconciler.reconcileOnce();
  assert.equal(notices.length, 1, 'stale уведомляет один раз');
});

test('stale возвращается в active, когда сессия снова найдена', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  bindings.markSessionStale('session-a', 'not-found');
  const { reconciler, syncs } = makeReconciler({ sessions: [session('session-a', 'A')] });

  const summary = await reconciler.reconcileOnce();
  assert.equal(summary.revived, 1);
  assert.equal(bindings.get(42, 7).status, 'active');
  assert.deepEqual(bindings.activeTargets('session-a'), ['42:7']);
  assert.deepEqual(syncs, ['sync']);
});

test('reconcile: TOPIC_NOT_MODIFIED считается синхронизацией, проба не путает её с ошибкой', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A', area: '/workspace' });
  const edits = [];
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-a', 'A')],
    archived: async () => [],
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async (payload) => { edits.push(payload); return { ok: false, description: 'Bad Request: TOPIC_NOT_MODIFIED' }; },
    log: { error() {} },
  });

  const first = await reconciler.reconcileOnce();
  assert.equal(first.renamed, 1);
  assert.equal(bindings.get(42, 7).topicName, 'crypto · A');
  const second = await reconciler.reconcileOnce();
  assert.equal(second.renamed, 0);
  assert.equal(edits.length, 1, 'в пределах 30 минут живость не перепроверяем');
});

test('удалённая тема: привязка снимается, уведомление уходит в General', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'Test', area: '/workspace' });
  const notices = [];
  const syncs = [];
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-a', 'Test')],
    archived: async () => [],
    watchers: { sync: () => syncs.push('sync') },
    send: async (chatId, threadId, text) => { notices.push({ chatId, threadId, text }); return { ok: true }; },
    editTopic: async () => ({ ok: false, description: 'Bad Request: TOPIC_ID_INVALID' }),
    log: { error() {}, log() {} },
  });

  const summary = await reconciler.reconcileOnce();
  assert.equal(summary.dropped, 1);
  assert.equal(bindings.get(42, 7), null);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].threadId, 0, 'пишем в General, темы уже нет');
  assert.match(notices[0].text, /удалена/);
  assert.deepEqual(syncs, ['sync']);
});

test('ошибка прав не выдаёт живую тему за удалённую', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A', area: '/workspace' });
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-a', 'A')],
    archived: async () => [],
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async () => ({ ok: false, description: 'Bad Request: not enough rights to manage topics' }),
    log: { error() {} },
  });

  const summary = await reconciler.reconcileOnce();
  assert.equal(summary.dropped, 0);
  assert.equal(bindings.get(42, 7).status, 'active');
});

test('привязка к subagent-сессии снимается сверкой', async () => {
  resetBindings();
  bindings.bind({ chatId: -100, threadId: 320, sessionId: 'sub-1', title: 'S', area: '/workspace' });
  const { reconciler } = makeReconciler({
    sessions: [{
      sessionId: 'sub-1', parentSessionId: 'session-a', cwd: '/workspace',
      projections: { values: { title: 'S', subagent: { mode: 'continuable' } } },
    }],
  });
  await reconciler.reconcileOnce();
  assert.equal(bindings.get(-100, 320), null);
});

test('сетевой сбой editForumTopic: один повтор, warn без undefined и троттлинг', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A', area: '/workspace' });
  let calls = 0;
  const clock = { now: Date.now() };
  const { reconciler, warns } = makeReconciler({
    sessions: [session('session-a', 'A')],
    clock,
    editTopic: async () => { calls += 1; return { ok: false, error: 'fetch failed' }; },
  });
  await reconciler.reconcileOnce();
  assert.equal(calls, 2, 'один повтор на сетевой сбой');
  assert.equal(warns.length, 1, 'одна строка предупреждения');
  assert.match(warns[0], /не проверено из-за сети/);
  assert.doesNotMatch(warns[0], /undefined/);

  // вторая тема в том же окне — повтора нет, предупреждение не повторяется
  bindings.bind({ chatId: 42, threadId: 8, sessionId: 'session-b', title: 'B', area: '/workspace' });
  calls = 0;
  await reconciler.reconcileOnce();
  assert.equal(calls, 2, 'у второй темы тоже один повтор');
  assert.equal(warns.length, 1, 'предупреждения троттлятся 30 минут');

  // через 30 минут — снова предупреждение
  clock.now += 31 * 60 * 1000;
  await reconciler.reconcileOnce();
  assert.equal(warns.length, 2, 'раз в 30 минут предупреждение повторяется');
});

test('ответ Telegram (не сеть) не повторяется и остаётся ошибкой', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A', area: '/workspace' });
  let calls = 0;
  const errors = [];
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-a', 'A')],
    archived: async () => [],
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async () => { calls += 1; return { ok: false, error_code: 400, description: 'Bad Request: chat not found' }; },
    log: { error: (a, b, c) => errors.push(String(c)), warn: () => {} },
  });
  await reconciler.reconcileOnce();
  assert.equal(calls, 1, 'ответ Telegram — без повтора');
  assert.match(errors[0], /chat not found/);
});
