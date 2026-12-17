/**
 * @file test/archive-sync.test.js
 * @role Тесты автоматики «архив сессии ↔ тема в боте»: T-124…T-127, гистерезис
 *       `ARCHIVE_GRACE_MS`, защита General и служебных тем, /archive_sync, /bindings.
 * @uses src/features/reconcile, src/features/archive-sync, src/features/bindings, src/lib/telegram,
 *       src/commands, src/handlers
 * @invariants Сеть подменена: fetch фейковый, состояние — во временном файле, DSH не вызывается.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-archive-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner';
process.env.WORKDIR = '/workspace';

const test = require('node:test');
const assert = require('node:assert/strict');

// watcher'ы не нужны: сеть запрещена, подписки поднимать некуда.
const watchersPath = require.resolve('../src/features/watchers');
require.cache[watchersPath] = {
  id: watchersPath, filename: watchersPath, loaded: true,
  exports: { sync: () => ({ watchers: 0, targets: 0 }) },
};

const config = require('../src/config');
config.ALLOWED.push('42', '-1001');

const { state } = require('../src/store');
const bindings = require('../src/features/bindings');
const reconcileModule = require('../src/features/reconcile');
const { createReconciler } = reconcileModule;
const archiveSync = require('../src/features/archive-sync');

const CHAT = 42;
const TOPIC = 7;
const MINUTE = 60 * 1000;

function reset() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
  state.archiveSync = false;
}

function session(id, title, cwd = '/workspace') {
  return { sessionId: id, cwd, projections: { values: { title } } };
}

function makeReconciler({ sessions = [], archived = [], clock, closeOk = true, reopenOk = true } = {}) {
  const closed = [];
  const opened = [];
  const notices = [];
  const syncs = [];
  const errors = [];
  const timer = clock || { value: Date.now() };
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => sessions,
    archived: async () => archived,
    watchers: { sync: () => syncs.push('sync') },
    send: async (chatId, threadId, text) => { notices.push({ chatId, threadId, text }); return { ok: true }; },
    editTopic: async () => ({ ok: true }),
    closeTopic: async (payload) => {
      closed.push(payload);
      return closeOk ? { ok: true } : { ok: false, description: 'Bad Request: not enough rights to manage topics' };
    },
    reopenTopic: async (payload) => {
      opened.push(payload);
      return reopenOk ? { ok: true } : { ok: false, description: 'Bad Request: not enough rights to manage topics' };
    },
    now: () => timer.value,
    delay: async () => {},
    log: { error: (...args) => errors.push(args.join(' ')), warn: () => {}, log: () => {} },
  });
  return { reconciler, closed, opened, notices, syncs, errors, timer };
}

/** Начать с «живой» темы: сессия есть, привязка active. */
function bindLive(sessionId = 'session-a', { chatId = CHAT, threadId = TOPIC, topicName = 'crypto · A', title = 'A' } = {}) {
  bindings.bind({ chatId, threadId, sessionId, title, area: '/workspace/projects/crypto', topicName });
}

// --- close/reopenForumTopic: TOPIC_NOT_MODIFIED — успех -----------------------

test('closeForumTopic/reopenForumTopic: ok, TOPIC_NOT_MODIFIED — успех, отказ — ошибка', async () => {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const urls = [];
  const replies = [
    { ok: true, result: true },
    { ok: false, description: 'Bad Request: TOPIC_NOT_MODIFIED' },
    { ok: false, description: 'Bad Request: TOPIC_ID_INVALID' },
  ];
  globalThis.fetch = async (url) => { urls.push(String(url)); return { json: async () => replies.shift() }; };
  console.error = () => {};
  try {
    const { closeForumTopic, reopenForumTopic } = require('../src/lib/telegram');
    const closed = await closeForumTopic(CHAT, TOPIC);
    assert.equal(closed.ok, true, 'штатное закрытие');
    const reopened = await reopenForumTopic(CHAT, TOPIC);
    assert.equal(reopened.ok, true, 'TOPIC_NOT_MODIFIED — не ошибка, состояние уже нужное');
    assert.equal(reopened.notModified, true);
    const refused = await closeForumTopic(CHAT, TOPIC);
    assert.equal(refused.ok, false, 'настоящий отказ остаётся отказом');
    assert.match(refused.description, /TOPIC_ID_INVALID/);
    assert.match(urls[0], /closeForumTopic$/);
    assert.match(urls[1], /reopenForumTopic$/);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
});

// --- по умолчанию выключено ---------------------------------------------------

test('/archive_sync по умолчанию выключена, состояние читается из state', () => {
  reset();
  assert.equal(archiveSync.enabled(), false, 'по умолчанию — выключено');
  archiveSync.setEnabled(true);
  assert.equal(archiveSync.enabled(), true);
  assert.equal(state.archiveSync, true, 'живёт в state.archiveSync');
  archiveSync.setEnabled(false);
  assert.equal(state.archiveSync, false);
});

// --- T-124: сессия ушла в архив — тема закрывается один раз -------------------

test('T-124: сессия в архиве — тема закрывается один раз, строка одна', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const { reconciler, closed, notices } = makeReconciler({
    sessions: [session('session-a', 'A')],
    archived: ['session-a'],
  });

  const first = await reconciler.reconcileOnce();

  assert.equal(closed.length, 1, 'тема закрыта один раз');
  assert.deepEqual(closed[0], { chat_id: CHAT, message_thread_id: TOPIC });
  assert.equal(first.closed, 1);
  assert.equal(notices.length, 1, 'ровно одна строка в тему');
  assert.match(notices[0].text, /Сессия в архиве — тема закрыта/);
  const b = bindings.get(CHAT, TOPIC);
  assert.equal(b.status, 'stale');
  assert.equal(b.lastError, 'archived');
  assert.equal(b.topicClosed, true, 'в привязке видно, что тема закрыта');

  const second = await reconciler.reconcileOnce();
  assert.equal(closed.length, 1, 'повторно не закрываем');
  assert.equal(notices.length, 1, 'уведомление однократное');
  assert.equal(second.closed, 0);
});

test('archive_sync выключена: тема не закрывается, работает прежнее уведомление', async () => {
  reset();
  bindLive();
  const { reconciler, closed, opened, notices } = makeReconciler({
    sessions: [session('session-a', 'A')],
    archived: ['session-a'],
  });

  await reconciler.reconcileOnce();

  assert.equal(closed.length, 0, 'closeForumTopic не зовём');
  assert.equal(opened.length, 0);
  assert.equal(notices.length, 1);
  assert.match(notices[0].text, /Сессия ушла в архив/);
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, undefined);
});

test('включили позже: уже stale архивная тема закрывается со следующей сверки', async () => {
  reset();
  bindLive();
  const off = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'] });
  await off.reconciler.reconcileOnce();
  assert.equal(off.closed.length, 0);
  assert.equal(bindings.get(CHAT, TOPIC).status, 'stale');

  archiveSync.setEnabled(true);
  const on = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'] });
  await on.reconciler.reconcileOnce();

  assert.equal(on.closed.length, 1, 'закрываем при следующей сверке');
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, true);
});

test('General и служебные темы не закрываем даже при включённой автоматике', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive('session-g', { threadId: 0, topicName: '' });
  bindLive('session-alert', { threadId: 9, topicName: 'Алерты', title: 'Алерты' });
  bindLive('session-cross', { threadId: 10, topicName: 'Кросс-тест отчёт', title: 'Кросс-тест отчёт' });
  const { reconciler, closed } = makeReconciler({
    sessions: [session('session-g', 'General'), session('session-alert', 'Алерты'), session('session-cross', 'Кросс-тест')],
    archived: ['session-g', 'session-alert', 'session-cross'],
  });

  await reconciler.reconcileOnce();

  assert.equal(closed.length, 0, 'ни General, ни служебные темы не трогаем');
  assert.equal(bindings.get(CHAT, 0).topicClosed, undefined);
  assert.equal(bindings.get(CHAT, 9).topicClosed, undefined);
});

test('отказ Telegram на closeForumTopic: лог, одно уведомление в General, привязка не меняется', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const clock = { value: Date.now() };
  const { reconciler, notices, errors } = makeReconciler({
    sessions: [session('session-a', 'A')],
    archived: ['session-a'],
    closeOk: false,
    clock,
  });

  await reconciler.reconcileOnce();

  const b = bindings.get(CHAT, TOPIC);
  assert.equal(b.status, 'stale', 'сессия всё равно stale');
  assert.notEqual(b.topicClosed, true, 'привязка не врёт про закрытие');
  const general = notices.filter((n) => n.threadId === 0);
  assert.equal(general.length, 1, 'одно уведомление в General');
  assert.match(general[0].text, /Не смог закрыть тему #7/);
  assert.ok(errors.some((e) => /не смог закрыть тему/.test(e) && /not enough rights/.test(e)),
    'причина в логе: ' + errors.join(' | '));

  await reconciler.reconcileOnce();
  assert.equal(notices.filter((n) => n.threadId === 0).length, 1, 'уведомление приглушено окном');
});

// --- T-125: сессия вернулась — тема открывается на второй сверке ---------------

test('T-125: сессия вернулась — открываем на второй сверке, одна строка', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const clock = { value: Date.now() };
  const first = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'], clock });
  await first.reconciler.reconcileOnce();
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, true);

  // Сессию сняли с архива: первая сверка только замечает возвращение.
  const back = makeReconciler({ sessions: [session('session-a', 'A')], archived: [], clock });
  await back.reconciler.reconcileOnce();
  assert.equal(back.opened.length, 0, 'сразу не открываем — гистерезис');
  assert.equal(bindings.get(CHAT, TOPIC).status, 'stale', 'пока ждём, тема ещё закрыта');
  assert.ok(Number(bindings.get(CHAT, TOPIC).cameBackAt) > 0, 'когда вернулась — записано');
  assert.equal(back.notices.length, 0, 'строк в теме нет');

  // Через 5 минут (следующая сверка) — открываем.
  clock.value += 5 * MINUTE;
  await back.reconciler.reconcileOnce();
  assert.equal(back.opened.length, 1, 'тема открыта');
  assert.deepEqual(back.opened[0], { chat_id: CHAT, message_thread_id: TOPIC });
  const b = bindings.get(CHAT, TOPIC);
  assert.equal(b.status, 'active');
  assert.equal(b.topicClosed, false);
  assert.equal(b.cameBackAt, 0);
  const texts = back.notices.map((n) => n.text);
  assert.ok(texts.some((t) => /Сессия вернулась из архива — тема открыта заново/.test(t)));
  assert.equal(back.notices.length, 1, 'ровно одна строка об открытии');
});

test('T-126: архив снят и возвращён до сверки — тему не дёргаем', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const { reconciler, closed, opened, notices } = makeReconciler({
    sessions: [session('session-a', 'A')],
    archived: [],
  });

  await reconciler.reconcileOnce();

  assert.equal(closed.length, 0, 'закрывать было нечего');
  assert.equal(opened.length, 0);
  assert.equal(notices.length, 0);
  assert.equal(bindings.get(CHAT, TOPIC).status, 'active');
});

test('T-126: вернулся и ушёл обратно за 5 минут — ждём заново, тему не дёргаем', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const clock = { value: Date.now() };
  const archived = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'], clock });
  await archived.reconciler.reconcileOnce();
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, true);

  // Вернулась, но через минуту снова в архиве — гистерезис начинается заново.
  const back = makeReconciler({ sessions: [session('session-a', 'A')], archived: [], clock });
  await back.reconciler.reconcileOnce();
  assert.ok(Number(bindings.get(CHAT, TOPIC).cameBackAt) > 0);

  clock.value += MINUTE;
  const again = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'], clock });
  await again.reconciler.reconcileOnce();
  assert.equal(again.opened.length, 0, 'открывать нечего: снова архив');
  assert.equal(Number(bindings.get(CHAT, TOPIC).cameBackAt) || 0, 0, 'гистерезис сброшен');
  assert.equal(again.closed.length, 0, 'тема уже закрыта — второй раз не закрываем');

  // И только после полных 5 минут вне архива тема открывается.
  const back2 = makeReconciler({ sessions: [session('session-a', 'A')], archived: [], clock });
  await back2.reconciler.reconcileOnce();
  assert.equal(back2.opened.length, 0);
  clock.value += 5 * MINUTE;
  await back2.reconciler.reconcileOnce();
  assert.equal(back2.opened.length, 1);
});

test('вернулась сессия, тема не была закрыта — просто возвращаем active', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  bindings.markSessionStale('session-a', 'session-not-found');
  const { reconciler, opened, closed, notices } = makeReconciler({
    sessions: [session('session-a', 'A')],
    archived: [],
  });

  const summary = await reconciler.reconcileOnce();

  assert.equal(summary.revived, 1);
  assert.equal(opened.length, 0, 'открывать нечего');
  assert.equal(closed.length, 0);
  assert.equal(notices.length, 0);
  assert.equal(bindings.get(CHAT, TOPIC).status, 'active');
});

// --- команда /archive_sync и /bindings ---------------------------------------

function captureTelegram(handler) {
  const realFetch = globalThis.fetch;
  const texts = [];
  globalThis.fetch = async (url, options) => {
    if (/sendMessage/.test(String(url))) texts.push(String(JSON.parse(String(options.body)).text || ''));
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  return handler(texts).finally(() => { globalThis.fetch = realFetch; });
}

test('/archive_sync: показывает состояние, включает и выключает автоматику', async () => {
  reset();
  const { handleCommand } = require('../src/commands');
  const texts = [];
  await captureTelegram(async (out) => {
    await handleCommand('/archive_sync', '', CHAT, TOPIC, 'owner');
    await handleCommand('/archive_sync', 'on', CHAT, TOPIC, 'owner');
    await handleCommand('/archive_sync', 'off', CHAT, TOPIC, 'owner');
    await handleCommand('/archive_sync', 'может быть', CHAT, TOPIC, 'owner');
    texts.push(...out);
  });

  assert.match(texts[0], /архив/i);
  assert.match(texts[0], /⚪ выкл/, 'по умолчанию выключено');
  assert.match(texts[1], /🟢 вкл/, 'включили');
  assert.match(texts[2], /⚪ выкл/, 'выключили');
  assert.match(texts[3], /Формат: \/archive_sync on\|off/, 'непонятный аргумент — подсказка');
  assert.equal(state.archiveSync, false);
});

test('/bindings показывает, что тема закрыта', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const r = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'] });
  await r.reconciler.reconcileOnce();
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, true);

  const { handleCommand } = require('../src/commands');
  const texts = [];
  await captureTelegram(async (out) => {
    await handleCommand('/bindings', '', CHAT, TOPIC, 'owner');
    texts.push(...out);
  });
  assert.match(texts.join('\n'), /тема закрыта/);
});

// --- T-127: сообщение в закрытую тему -----------------------------------------

test('T-127: сообщение в закрытую тему не запускает задачу', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const r = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'] });
  await r.reconciler.reconcileOnce();

  const tasks = require('../src/tasks');
  let turns = 0;
  tasks.setTurnRunner(async () => { turns += 1; return { text: 'ход' }; });
  const texts = [];
  try {
    const { handleMessage } = require('../src/handlers');
    await captureTelegram(async (out) => {
      await handleMessage({ chat: { id: CHAT }, from: { id: 42 }, message_thread_id: TOPIC, text: 'продолжи работу' });
      texts.push(...out);
    });
  } finally {
    tasks.setTurnRunner(null);
  }

  assert.equal(turns, 0, 'задача не запущена');
  assert.equal(texts.length, 1, 'один ответ и ничего больше');
  assert.match(texts[0], /Эта тема закрыта: сессия в архиве/);
  assert.match(texts[0], /\/open/);
});

test('T-127: в закрытой теме команды продолжают работать', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const r = makeReconciler({ sessions: [session('session-a', 'A')], archived: ['session-a'] });
  await r.reconciler.reconcileOnce();

  const texts = [];
  const { handleMessage } = require('../src/handlers');
  await captureTelegram(async (out) => {
    await handleMessage({ chat: { id: CHAT }, from: { id: 42 }, message_thread_id: TOPIC, text: '/archive_sync' });
    texts.push(...out);
  });

  assert.match(texts.join('\n'), /⚪ выкл|🟢 вкл/, 'команда отработала, а не упала в отказ');
});

// --- лимиты Telegram (429) и пакетный режим -----------------------------------

function binder429({ replies = [], archived = ['session-a'], sessions }) {
  const waits = [];
  const calls = [];
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => sessions || [session('session-a', 'A')],
    archived: async () => archived,
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async () => ({ ok: true }),
    closeTopic: async (payload) => {
      calls.push(payload);
      const next = replies.length ? replies.shift() : { ok: true };
      return next;
    },
    reopenTopic: async () => ({ ok: true }),
    now: () => Date.now(),
    delay: async (ms) => { waits.push(ms); },
    log: { error() {}, warn() {}, log() {} },
  });
  return { reconciler, waits, calls };
}

test('429 с коротким retry_after: ждём и повторяем — тема закрыта', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const { reconciler, waits, calls } = binder429({
    replies: [{ ok: false, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } }],
  });

  const summary = await reconciler.reconcileOnce();

  assert.equal(calls.length, 2, 'один повтор после ожидания');
  assert.ok(waits.includes(3000), 'ждём столько, сколько просит Telegram: ' + waits.join(','));
  assert.equal(bindings.get(CHAT, TOPIC).topicClosed, true);
  assert.equal(summary.closed, 1);
  assert.equal(summary.deferred, 0);
});

test('429 с большим retry_after: тему откладываем без ошибки и без ожидания', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  const { reconciler, waits, calls } = binder429({
    replies: [{ ok: false, description: 'Too Many Requests: retry after 41', parameters: { retry_after: 41 } }],
  });

  const summary = await reconciler.reconcileOnce();

  assert.equal(calls.length, 1, 'долго не ждём — переносим на следующую сверку');
  assert.ok(!waits.includes(41000), 'и не спим 41 секунду внутри сверки');
  assert.equal(summary.deferred, 1);
  assert.equal(summary.closed, 0);
  assert.notEqual(bindings.get(CHAT, TOPIC).topicClosed, true, 'привязка не врёт про закрытие');
  assert.equal(bindings.get(CHAT, TOPIC).status, 'stale', 'сессия всё равно stale');
});

test('пакет: за одну сверку трогаем не больше лимита тем', async () => {
  reset();
  archiveSync.setEnabled(true);
  const total = reconcileModule.TOPIC_BATCH_LIMIT + 2;
  const sessions = [];
  const archived = [];
  for (let i = 0; i < total; i++) {
    const threadId = 100 + i;
    bindLive('session-' + i, { threadId, title: 'T' + i, topicName: 'crypto · T' + i });
    sessions.push(session('session-' + i, 'T' + i));
    archived.push('session-' + i);
  }
  const { reconciler, calls } = binder429({ archived, sessions });

  const first = await reconciler.reconcileOnce();
  assert.equal(calls.length, reconcileModule.TOPIC_BATCH_LIMIT, 'за сверку — не больше лимита');
  assert.equal(first.closed, reconcileModule.TOPIC_BATCH_LIMIT);
  assert.equal(first.deferred, total - reconcileModule.TOPIC_BATCH_LIMIT, 'остальное отложено');

  const second = await reconciler.reconcileOnce();
  assert.equal(calls.length, total, 'следующая сверка добирает остаток');
  assert.equal(second.closed, total - reconcileModule.TOPIC_BATCH_LIMIT);
});

test('между операциями с темами — пауза', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive('session-a', { threadId: 100, title: 'A', topicName: 'crypto · A' });
  bindLive('session-b', { threadId: 101, title: 'B', topicName: 'crypto · B' });
  const { reconciler, waits } = binder429({
    sessions: [session('session-a', 'A'), session('session-b', 'B')],
    archived: ['session-a', 'session-b'],
  });

  await reconciler.reconcileOnce();

  assert.ok(waits.includes(reconcileModule.TOPIC_PACE_MS),
    'пауза между closeForumTopic: ' + waits.join(','));
});

test('429 на editForumTopic: проверка темы повторяется один раз', async () => {
  reset();
  archiveSync.setEnabled(true);
  bindLive();
  let calls = 0;
  const reconciler = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-a', 'A')],
    archived: async () => [],
    watchers: { sync() {} },
    send: async () => ({ ok: true }),
    editTopic: async () => {
      calls += 1;
      return calls === 1
        ? { ok: false, description: 'Too Many Requests: retry after 2', parameters: { retry_after: 2 } }
        : { ok: true };
    },
    closeTopic: async () => ({ ok: true }),
    reopenTopic: async () => ({ ok: true }),
    now: () => Date.now(),
    delay: async () => {},
    log: { error() {}, warn() {}, log() {} },
  });

  await reconciler.reconcileOnce();

  assert.equal(calls, 2, 'один повтор на 429 в проверке темы');
  assert.equal(bindings.get(CHAT, TOPIC).status, 'active');
});

test('сводка сверки показывает закрытые, открытые и отложенные', () => {
  const text = reconcileModule.summaryText({ checked: 3, active: 1, stale: 2, renamed: 0, dropped: 0, closed: 2, reopened: 1, deferred: 4 });
  assert.match(text, /закрыто 2/);
  assert.match(text, /открыто 1/);
  assert.match(text, /отложено 4/);
});

test('archive sync: mode=delete включает отсчёт и сохраняется', () => {
  state.archiveMode = 'close';
  state.archiveDeleteSince = 0;
  assert.equal(archiveSync.mode(), 'close');
  assert.equal(archiveSync.setMode('delete'), 'delete');
  assert.equal(archiveSync.mode(), 'delete');
  assert.ok(archiveSync.deleteSince() > 0, 'отсчёт удаления с момента включения');
  assert.match(archiveSync.statusText(), /delete/);
  assert.equal(archiveSync.setMode('нет'), null);
  state.archiveMode = 'close';
});

test('reconcile mode=delete: удаляет после 5 минут в архиве и создаёт новую тему при возврате', async () => {
  reset();
  state.archiveSync = true;
  state.archiveMode = 'delete';
  state.archiveDeleteSince = 1000;
  bindLive('session-del');
  const timer = { value: 1000 };
  const deleted = [];
  const created = [];
  const rec = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-del', 'Del')],
    archived: async () => new Set(['session-del']),
    watchers: { sync: () => {} },
    send: async () => ({ ok: true }),
    editTopic: async () => ({ ok: true }),
    closeTopic: async () => ({ ok: true }),
    reopenTopic: async () => ({ ok: true }),
    deleteTopic: async (payload) => { deleted.push(payload); return { ok: true }; },
    createTopic: async (s) => { created.push(s); return { ok: true, chatId: CHAT, threadId: 55 }; },
    now: () => timer.value, delay: async () => {},
    log: { error: () => {}, warn: () => {}, log: () => {} },
  });
  await rec.reconcileOnce();
  assert.equal(deleted.length, 0, 'сразу не удаляем');
  timer.value += 6 * MINUTE;
  await rec.reconcileOnce();
  assert.equal(deleted.length, 1, 'через 5 минут тема удалена');
  const stale = bindings.list().find((b) => b.sessionId === 'session-del');
  assert.equal(stale.topicDeleted, true);
  const recBack = createReconciler({
    getApi: async () => ({}),
    listSessions: async () => [session('session-del', 'Del')],
    archived: async () => new Set(),
    watchers: { sync: () => {} },
    send: async () => ({ ok: true }),
    editTopic: async () => ({ ok: true }),
    closeTopic: async () => ({ ok: true }),
    reopenTopic: async () => ({ ok: true }),
    deleteTopic: async () => ({ ok: true }),
    createTopic: async (s) => { created.push(s); return { ok: true, chatId: CHAT, threadId: 55 }; },
    now: () => timer.value, delay: async () => {},
    log: { error: () => {}, warn: () => {}, log: () => {} },
  });
  await recBack.reconcileOnce();
  assert.equal(created.length, 1, 'новая тема создана');
  assert.equal(created[0].sessionId, 'session-del');
  state.archiveMode = 'close';
  state.archiveDeleteSince = 0;
});
