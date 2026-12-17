/**
 * @file test/dashboard.test.js
 * @role Тесты General-дашборда: текст, хеш подписи, троттлинг, закрепление,
 *       пропавшее сообщение и права закрепления (T-170…T-176, без сети).
 * @uses src/features/dashboard
 * @invariants Telegram подменён, состояние — в памяти; тест не ходит в сеть.
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890';
process.env.ALLOWED_USERS = '42:owner';

const test = require('node:test');
const assert = require('node:assert/strict');
const dashboardModule = require('../src/features/dashboard');

const CHAT = -1001234567890;

/** Магазин в памяти: state и счётчик сохранений. */
function makeStore(initial = {}) {
  return {
    state: { ...initial },
    saves: 0,
    save() { this.saves += 1; },
  };
}

/**
 * Дашборд с фейковым Telegram. Ответы по методам можно переопределить функцией:
 * она получает payload и номер вызова — так эмулируются ошибки прав и удаление.
 */
function makeDashboard(overrides = {}) {
  const calls = [];
  const sent = [];
  const responses = overrides.responses || {};
  let messageId = overrides.messageId || 555;
  const tg = async (method, payload) => {
    calls.push({ method, payload });
    if (typeof responses[method] === 'function') {
      const out = responses[method](payload, calls);
      if (out) return out;
    }
    if (responses[method]) return responses[method];
    if (method === 'sendMessage') return { ok: true, result: { message_id: messageId } };
    return { ok: true, result: true };
  };
  tg.calls = calls;
  const send = async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); return { ok: true }; };
  const store = overrides.store || makeStore();
  let clock = 1_700_000_000_000;
  const clockNow = () => clock;
  const data = {
    uptimeSec: 4800,
    active: 0,
    queued: 1,
    themes: { active: 14, archive: 31, service: 2 },
  };
  const dashboard = dashboardModule.createDashboard({
    store,
    tg,
    send,
    now: clockNow,
    version: '1.14.0',
    bindings: { list: () => overrides.records || [] },
    metrics: { snapshot: () => ({ uptimeSec: data.uptimeSec, queue: { active: data.active, now: data.queued } }) },
    approvals: { health: () => ({ approvals: { open: 0 } }) },
    questions: { questionStats: () => ({ open: 2 }) },
    config: { ALLOWED: [String(CHAT)], ALLOWED_USERS: ['42'] },
    log: { error: () => {}, log: () => {} },
    ...overrides.options,
  });
  return {
    dashboard, store, tg, sent, data,
    advance(ms) { clock += ms; },
    setMessageId(id) { messageId = id; },
  };
}

test('dashboardText: строки как в макете, время МСК, тегов нет до этапа 2', () => {
  const updatedAt = Date.UTC(2026, 11, 7, 5, 27); // 08:27 МСК
  const text = dashboardModule.dashboardText({
    version: '1.14.0', uptimeSec: 4800, active: 0, queued: 0,
    themes: { active: 14, archive: 31, service: 2 }, questions: 0, approvals: 0, updatedAt,
  });
  const lines = text.split('\n');
  assert.equal(lines[0], '🛰 Stratum · General');
  assert.equal(lines[1], 'бот 1.14.0 · up 1ч 20м · active 0 · queued 0');
  assert.equal(lines[2], 'Темы: 14 активных · 31 архив · 2 служебные');
  assert.equal(lines[3], 'Вопросы: 0 · Подтверждения: 0');
  assert.equal(lines[4], 'Ждут ответа: 0');
  assert.equal(lines[5], 'Обновлено 08:27 МСК');
  assert.ok(!/Теги/.test(text), 'строки тегов без магазина тегов быть не должно');
  const withTags = dashboardModule.dashboardText({ themes: {}, tags: { total: 12, top: '#проект 8' } });
  assert.match(withTags, /Теги: 12 · #проект 8/);
});

test('dashboardText: склонение по числу', () => {
  const one = dashboardModule.dashboardText({ themes: { active: 1, archive: 1, service: 1 } });
  assert.match(one, /Темы: 1 активная · 1 архив · 1 служебная/);
  const many = dashboardModule.dashboardText({ themes: { active: 22, archive: 31, service: 0 } });
  assert.match(many, /22 активные · 31 архив · 0 служебных/);
});

test('uptimeText: минуты и часы', () => {
  assert.equal(dashboardModule.uptimeText(30), '<1м');
  assert.equal(dashboardModule.uptimeText(120), '2м');
  assert.equal(dashboardModule.uptimeText(3600), '1ч 0м');
  assert.equal(dashboardModule.uptimeText(4800), '1ч 20м');
  assert.equal(dashboardModule.uptimeText(-5), '<1м');
});

test('signatureText: время обновления в подпись не входит', () => {
  const text = dashboardModule.dashboardText({ updatedAt: Date.UTC(2026, 11, 7, 5, 27) });
  const later = dashboardModule.dashboardText({ updatedAt: Date.UTC(2026, 11, 7, 6, 0) });
  assert.notEqual(text, later, 'текст различается временем');
  assert.equal(dashboardModule.signatureText(text), dashboardModule.signatureText(later));
  assert.notEqual(dashboardModule.signatureText(text), dashboardModule.signatureText(text.replace('Вопросы: 0', 'Вопросы: 1')));
});

test('dashboardMarkup: каталог тем и действия', () => {
  const buttons = dashboardModule.dashboardMarkup().inline_keyboard.flat();
  const callbacks = buttons.map((b) => b.callback_data);
  assert.ok(callbacks.includes('tp:menu'));
  assert.ok(callbacks.includes('dash:sessions'));
  assert.ok(callbacks.includes('dash:health'));
  assert.ok(callbacks.includes('dash:reconcile'));
  assert.ok(callbacks.includes('dash:logs'));
  assert.ok(callbacks.includes('dash:tags'));
  for (const b of buttons) assert.ok(b.callback_data.length <= 64);
});

test('create: сообщение отправлено в General, закреплено и запомнено (T-170)', async () => {
  const { dashboard, store, tg } = makeDashboard();
  const res = await dashboard.create(CHAT);
  assert.equal(res.ok, true);
  assert.equal(res.created, true);
  const sentMsg = tg.calls.find((c) => c.method === 'sendMessage');
  assert.equal(sentMsg.payload.chat_id, CHAT);
  assert.equal(sentMsg.payload.message_thread_id, undefined, 'General — без threadId');
  assert.match(sentMsg.payload.text, /🛰 Stratum · General/);
  assert.ok(sentMsg.payload.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === 'tp:menu'));
  const pin = tg.calls.find((c) => c.method === 'pinChatMessage');
  assert.equal(pin.payload.message_id, 555);
  assert.equal(store.state.dashboard.chatId, CHAT);
  assert.equal(store.state.dashboard.messageId, 555);
  assert.equal(store.state.dashboard.pinned, true);
  assert.equal(typeof store.state.dashboard.hash, 'string');
});

test('refresh: без изменений не редактирует, троттлинг 60 секунд, force обходит', async () => {
  const { dashboard, tg, advance, data } = makeDashboard();
  await dashboard.create(CHAT);
  tg.calls.length = 0;

  let res = await dashboard.refresh();
  assert.equal(res.skipped, 'same');
  assert.equal(tg.calls.length, 0, 'ничего не менялось — правки нет');

  advance(10 * 1000);
  data.queued = 2;
  res = await dashboard.refresh();
  assert.equal(res.skipped, 'throttle', 'чаще раза в минуту не правим');
  assert.equal(tg.calls.length, 0);

  advance(60 * 1000);
  res = await dashboard.refresh();
  assert.equal(res.edited, true);
  assert.equal(tg.calls[0].method, 'editMessageText');
  assert.equal(tg.calls[0].payload.message_id, 555);

  tg.calls.length = 0;
  res = await dashboard.refresh({ force: true });
  assert.equal(res.edited || res.skipped, true, 'force проходит троттлинг');
  assert.equal(tg.calls[0].method, 'editMessageText');
});

test('refresh: сообщение удалили — создаём новое и закрепляем (T-172)', async () => {
  const { dashboard, store, tg, setMessageId } = makeDashboard({
    responses: {
      editMessageText: () => ({ ok: false, description: 'Bad Request: message to edit not found' }),
    },
  });
  await dashboard.create(CHAT);
  setMessageId(777);
  tg.calls.length = 0;
  const res = await dashboard.refresh({ force: true });
  assert.equal(res.ok, true);
  assert.equal(res.created, true);
  const methods = tg.calls.map((c) => c.method);
  assert.deepEqual(methods, ['editMessageText', 'sendMessage', 'pinChatMessage']);
  assert.equal(store.state.dashboard.messageId, 777, 'запомнили новое сообщение');
  assert.equal(store.state.dashboard.pinned, true);
  assert.equal(store.state.dashboard.hash.length, 16);
});

test('refresh: нет прав закрепить — дашборд есть, владелец предупреждён один раз (T-174)', async () => {
  const { dashboard, store, tg, sent } = makeDashboard({
    responses: { pinChatMessage: () => ({ ok: false, description: 'Bad Request: not enough rights to pin a message' }) },
  });
  const res = await dashboard.create(CHAT);
  assert.equal(res.ok, true);
  assert.equal(res.pinned, false);
  assert.equal(store.state.dashboard.pinned, false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, '42', 'предупреждение в личку владельцу');
  assert.match(sent[0].text, /закрепить не удалось/);
  await dashboard.create(CHAT);
  assert.equal(sent.length, 1, 'второй раз не шумим');
});

test('рестарт: тот же messageId, текст обновлён, новый не создаётся (T-171)', async () => {
  const store = makeStore();
  const first = makeDashboard({ store });
  await first.dashboard.create(CHAT);
  const savedId = store.state.dashboard.messageId;

  const second = makeDashboard({ store });
  second.data.queued = 3;
  second.advance(10 * 60 * 1000);
  const res = await second.dashboard.ensureOnStart();
  assert.equal(res.ok, true);
  assert.equal(res.edited, true);
  const edit = second.tg.calls.find((c) => c.method === 'editMessageText');
  assert.equal(edit.payload.message_id, savedId);
  assert.ok(!second.tg.calls.some((c) => c.method === 'sendMessage'), 'новое сообщение не отправлялось');
  assert.ok(!second.tg.calls.some((c) => c.method === 'pinChatMessage'), 'закрепление не дублируется');
});

test('ensure: существующий дашборд правится, второго сообщения нет', async () => {
  const { dashboard, tg, advance } = makeDashboard();
  await dashboard.create(CHAT);
  tg.calls.length = 0;
  advance(5 * 60 * 1000);
  const res = await dashboard.ensure(CHAT);
  assert.equal(res.ok, true);
  assert.equal(res.created, false);
  assert.equal(tg.calls.filter((c) => c.method === 'sendMessage').length, 0);
  assert.equal(tg.calls.filter((c) => c.method === 'editMessageText').length, 1);
});

test('ensure: ошибка правки не плодит второй дашборд', async () => {
  const { dashboard, tg, advance } = makeDashboard({
    responses: { editMessageText: () => ({ ok: false, description: 'Bad Request: message text is empty' }) },
  });
  await dashboard.create(CHAT);
  tg.calls.length = 0;
  advance(5 * 60 * 1000);
  const res = await dashboard.ensure(CHAT);
  assert.equal(res.ok, false, 'прочие ошибки — не повод создавать второй дашборд');
  assert.equal(tg.calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('rate limit 429: не считаем ошибкой и не создаём дубль', async () => {
  const { dashboard, tg, advance } = makeDashboard({
    responses: { editMessageText: () => ({ ok: false, error_code: 429, description: 'Too Many Requests: retry after 30' }) },
  });
  await dashboard.create(CHAT);
  tg.calls.length = 0;
  advance(5 * 60 * 1000);
  const res = await dashboard.ensure(CHAT);
  assert.equal(res.ok, true);
  assert.equal(res.created, false);
  assert.equal(tg.calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('ensureOnStart без записи ничего не делает: дашборд создаёт только /dashboard', async () => {
  const { dashboard, tg } = makeDashboard();
  const res = await dashboard.ensureOnStart();
  assert.equal(res.reason, 'none');
  assert.equal(tg.calls.length, 0);
});

test('сбор данных: темы этого чата, вопросы и подтверждения', async () => {
  const records = [
    { chatId: CHAT, threadId: 0, title: 'General', status: 'active' },
    { chatId: CHAT, threadId: 1, title: 'Сверка', status: 'active' },
    { chatId: CHAT, threadId: 2, title: 'Архив', status: 'stale' },
    { chatId: -100999, threadId: 3, title: 'Чужой чат', status: 'active' },
  ];
  const { dashboard } = makeDashboard({ records });
  const data = dashboard.collect(CHAT);
  assert.deepEqual(data.themes, { total: 3, active: 1, archive: 1, service: 1 });
  assert.equal(data.questions, 2);
  assert.equal(data.version, '1.14.0');
  assert.equal(data.active, 0);
  assert.equal(data.queued, 1);
});
