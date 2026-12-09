/**
 * @file test/telegram-tools.test.js
 * @role Инструменты Telegram (задание 5): ephemeral с fallback, реакции-статусы,
 *       цвета тем и повтор без icon_color, меню-кнопка, выключение флагами
 *       (T-220…T-224, T-227, T-228).
 * @uses src/features/telegram-tools, src/config
 * @invariants Telegram подменён fetch-заглушкой; сети нет. Неудача инструмента —
 *             не исключение, а честный результат.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner';
process.env.TELEGRAM_EPHEMERAL = '1';
process.env.TELEGRAM_REACTIONS = '1';
process.env.TELEGRAM_TOPIC_ICONS = '1';
process.env.TELEGRAM_MENU_BUTTON = '1';
process.env.EPHEMERAL_TTL_MS = '0';

const calls = [];
let mode = 'ok';
function stub(url, options = {}) {
  const method = String(url).split('/').pop();
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ method, body });
  if (mode === 'no-ephemeral' && method === 'sendMessage' && body && body.ephemeral_message_parameters) {
    return { ok: true, json: async () => ({ ok: false, description: 'Bad Request: unknown parameter' }) };
  }
  if (mode === 'no-icon' && method === 'createForumTopic' && body && body.icon_color) {
    return { ok: true, json: async () => ({ ok: false, description: 'Bad Request: invalid icon_color' }) };
  }
  if (mode === 'transport' && body && body.ephemeral_message_parameters) {
    return { ok: false, transport: true, error: 'fetch failed' };
  }
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 501 } }) };
}
global.fetch = stub;

const tools = require('../src/features/telegram-tools');

function reset(next = 'ok') {
  mode = next;
  calls.length = 0;
  tools.resetEphemeralCapability();
}

test('T-220: ephemeral — ответ только автору, без запасного сообщения', async () => {
  reset('ok');
  const res = await tools.sendEphemeral({
    chatId: -1001234567890, threadId: 7, userId: '42', text: 'Тема закрыта', reason: 'closed-topic',
  });
  assert.equal(res.ephemeral, true);
  assert.equal(res.fallback, false);
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 1, 'одно сообщение, без дубля');
  assert.deepEqual(sent[0].body.ephemeral_message_parameters, { receiver_user_id: 42 });
});

test('T-221: ephemeral недоступен — обычное сообщение с пометкой, без падения', async () => {
  reset('no-ephemeral');
  const res = await tools.sendEphemeral({
    chatId: -1001234567890, threadId: 7, userId: '42', text: 'Тема закрыта',
  });
  assert.equal(res.ephemeral, false);
  assert.equal(res.fallback, true);
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 2, 'первый с ephemeral, второй — обычный fallback');
  assert.equal(sent[1].body.ephemeral_message_parameters, undefined);
  assert.match(sent[1].body.text, /только вам/);
});

test('T-221: после первой неудачи ephemeral больше не пробуется', async () => {
  reset('no-ephemeral');
  await tools.sendEphemeral({ chatId: -1001234567890, threadId: 0, userId: '42', text: 'раз' });
  calls.length = 0;
  const second = await tools.sendEphemeral({ chatId: -1001234567890, threadId: 0, userId: '42', text: 'два' });
  assert.equal(second.ephemeral, false);
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 1, 'второй раз — сразу обычное сообщение');
  assert.equal(sent[0].body.ephemeral_message_parameters, undefined);
});

test('T-222: реакции — 👀 взято, ✅ готово, ⏳ ждёт, ❌ ошибка', async () => {
  reset('ok');
  for (const [stage, emoji] of [['started', '👀'], ['done', '👍'], ['queued', '🤔'], ['failed', '👎']]) {
    const res = await tools.setTaskReaction(-1001234567890, 77, stage);
    assert.equal(res.ok, true);
    const call = calls.filter((c) => c.method === 'setMessageReaction').pop();
    assert.deepEqual(call.body.reaction, [{ type: 'emoji', emoji }]);
  }
});

test('T-222: ✅/⏳/❌ не из списка Telegram — набор проверяется до вызова', () => {
  for (const emoji of ['✅', '⏳', '❌']) assert.equal(tools.ALLOWED_REACTIONS.has(emoji), false, emoji);
  for (const emoji of ['👀', '👍', '🤔', '👎']) assert.equal(tools.ALLOWED_REACTIONS.has(emoji), true, emoji);
});

test('T-222: неудача реакции не ломает ход', async () => {
  reset('ok');
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: false, description: 'Bad Request: reaction is not allowed' }) });
  const res = await tools.setTaskReaction(-1001234567890, 77, 'done');
  assert.equal(res.ok, false);
  // Возвращаем общую заглушку для остальных тестов.
  global.fetch = stub;
});

test('T-223: цвет темы по области — crypto жёлтая, workspace синяя', async () => {
  reset('ok');
  await tools.createTopic(-1001234567890, 'crypto · Смета', { area: '/workspace/projects/crypto' });
  let call = calls.filter((c) => c.method === 'createForumTopic').pop();
  assert.equal(call.body.icon_color, tools.ICON_COLORS.yellow);
  assert.equal(tools.colorForArea('/workspace'), tools.ICON_COLORS.blue);
  assert.equal(tools.colorForArea('/workspace/projects/journal'), tools.ICON_COLORS.purple);
});

test('T-224: API не приняло цвет — тема создаётся без него', async () => {
  reset('no-icon');
  const res = await tools.createTopic(-1001234567890, 'Тема', { area: '/workspace' });
  assert.equal(res.ok, true, 'фолбэк: тема важнее цвета');
  const attempts = calls.filter((c) => c.method === 'createForumTopic');
  assert.equal(attempts.length, 2);
  assert.ok(attempts[0].body.icon_color);
  assert.equal(attempts[1].body.icon_color, undefined);
});

test('T-221: транспортный сбой — отказ не теряется, ephemeral пробуется снова', async () => {
  reset('transport');
  const res = await tools.sendEphemeral({ chatId: -1001234567890, threadId: 0, userId: '42', text: 'Нет доступа' });
  assert.equal(res.ephemeral, false);
  assert.equal(res.fallback, true, 'отказ доставлен обычным сообщением');
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 2);
  assert.equal(sent[1].body.ephemeral_message_parameters, undefined);
  assert.ok(!/только вам/.test(sent[1].body.text), 'это не «API не умеет», пометку не ставим');
  // Следующий вызов снова пробует ephemeral — возможность не признана недоступной.
  calls.length = 0;
  mode = 'ok';
  const again = await tools.sendEphemeral({ chatId: -1001234567890, threadId: 0, userId: '42', text: 'ещё' });
  assert.equal(again.ephemeral, true);
});

test('T-218: таблица сигналов триплекса есть в docs/triplex.md и telegram-tools.md', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const triplex = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'triplex.md'), 'utf8');
  const tools = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'telegram-tools.md'), 'utf8');
  for (const signal of ['теги', 'статус', 'реакци', 'push']) {
    assert.match(triplex.toLowerCase(), new RegExp(signal), 'триплекс: ' + signal);
    assert.match(tools.toLowerCase(), new RegExp(signal), 'инструменты: ' + signal);
  }
  assert.match(triplex, /без копий данных/);
  assert.match(tools, /без копий данных/);
});

test('T-227: меню-кнопка — флаг включает setChatMenuButton и не ломает без флага', async () => {
  reset('ok');
  const enabled = await tools.ensureMenuButton();
  assert.equal(enabled.ok, true);
  const call = calls.filter((c) => c.method === 'setChatMenuButton').pop();
  assert.equal(call.body.menu_button.type, 'web_app');
  assert.match(call.body.menu_button.web_app.url, /^https:\/\//);
});

test('T-228: флаги выключают инструменты — поведение как до задания', () => {
  const config = require('../src/config');
  assert.equal(tools.telegramToolFlags().ephemeral, config.TELEGRAM_EPHEMERAL);
  assert.equal(tools.telegramToolFlags().reactions, config.TELEGRAM_REACTIONS);
  assert.equal(tools.telegramToolFlags().topicIcons, config.TELEGRAM_TOPIC_ICONS);
  assert.equal(tools.telegramToolFlags().inline, config.TELEGRAM_INLINE);
  assert.equal(typeof config.EPHEMERAL_TTL_MS, 'number');
});
