/**
 * @file test/binding-commands.test.js
 * @role Тесты команд и разбора аргумента: B6 (мёртвая тема не считается привязкой),
 *       B8 (General снимается), B9 (неоднозначное название не угадывается). Сеть подменена.
 * @uses src/commands, src/lib/telegram, src/features/sessions
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-commands-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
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
ALLOWED.push('42');
const { state } = require('../src/store');
const bindings = require('../src/features/bindings');
const { dropDeadBinding } = require('../src/lib/telegram');
const { unmappedReport } = require('../src/features/sessions');
const { handleCommand, resolveSession } = require('../src/commands');

function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

function lastSent() {
  return calls.filter((c) => c.url.includes('/sendMessage')).at(-1);
}

test('B9: точный id и название находятся, неоднозначность — список кандидатов', () => {
  const items = [
    { sessionId: 'session-aaaaaaaa-1111', cwd: '/workspace/projects/crypto', projections: { values: { title: 'Дашборд BTC' } } },
    { sessionId: 'session-bbbbbbbb-2222', cwd: '/workspace', projections: { values: { title: 'Дашборд BTC: сигналы' } } },
    { sessionId: 'session-cccccccc-3333', cwd: '/workspace', projections: { values: { title: 'Совсем другое' } } },
  ];
  assert.equal(resolveSession(items, 'session-cccccccc-3333').status, 'ok');
  assert.equal(resolveSession(items, 'session-cccccccc-3333').session.title, 'Совсем другое');
  assert.equal(resolveSession(items, 'Совсем другое').status, 'ok');
  assert.equal(resolveSession(items, 'aaaa').status, 'ok');
  assert.equal(resolveSession(items, 'Дашборд BTC').session.id, 'session-aaaaaaaa-1111');
  const ambiguous = resolveSession(items, 'Дашборд');
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.candidates.length, 2);
  assert.equal(resolveSession(items, 'нет-такой').status, 'not-found');
  assert.equal(resolveSession(items, '   ').status, 'empty');
});

test('алиас в занятой теме — явный отказ, а не перепривязка (Т-149)', () => {
  const { aliasConflict } = require('../src/commands');
  const other = { id: 'session-bbb' };
  assert.equal(aliasConflict(null, other), null, 'тема без привязки — алиас можно');
  assert.equal(aliasConflict({ sessionId: 'session-aaa', title: 'A' }, other).title, 'A');
  assert.equal(aliasConflict({ sessionId: 'session-bbb' }, other), null, 'та же сессия — не конфликт');
  assert.equal(aliasConflict({ sessionId: 'session-aaa' }, null), null);
});

test('B6: orphan/stale не считаются mapped, /sync видит сессию без темы', () => {
  const items = [
    { sessionId: 'session-a', projections: { values: { title: 'A' } } },
    { sessionId: 'session-b', projections: { values: { title: 'B' } } },
    { sessionId: 'session-c', projections: { values: { title: 'C' } } },
  ];
  const report = unmappedReport({
    items,
    bindingRows: [
      { key: '42:7', chatId: 42, threadId: 7, sessionId: 'session-a', status: 'active' },
      { key: '42:8', chatId: 42, threadId: 8, sessionId: 'session-b', status: 'orphan' },
      { key: '42:9', chatId: 42, threadId: 9, sessionId: 'session-c', status: 'stale' },
    ],
    archived: new Set(),
    chatId: 42,
  });
  assert.deepEqual(report.candidates.map((r) => r.sessionId), ['session-b']);
  assert.deepEqual(report.stale.map((b) => b.key), ['42:9']);
});

test('B8: мёртвая привязка General (threadId=0) снимается', async () => {
  resetBindings();
  bindings.bind({ chatId: 42, threadId: 0, sessionId: 'session-g', title: 'General' });
  assert.equal(bindings.get(42, 0).sessionId, 'session-g');
  await dropDeadBinding(42, 0);
  assert.equal(bindings.get(42, 0), null);
});

test('/bindings и /unbind работают с новой моделью', async () => {
  resetBindings();
  calls.length = 0;
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-a', title: 'A' });
  await handleCommand('/bindings', '', 42, 7, 'owner');
  assert.match(lastSent().body.text, /Привязки этого чата/);
  assert.match(lastSent().body.text, /активна/);

  await handleCommand('/unbind', '', 42, 7, 'owner');
  assert.match(lastSent().body.text, /Привязка снята/);
  assert.equal(bindings.get(42, 7), null);
});

test('/backup watch привязывает тему отчёта, /backup off снимает', async () => {
  calls.length = 0;
  await handleCommand('/backup', 'watch', 42, 77, 'owner');
  assert.equal(state.backupTopic, '42:77');
  assert.match(lastSent().body.text, /отчёт о бэкапах/);
  await handleCommand('/backup', 'off', 42, 77, 'owner');
  assert.equal(state.backupTopic, undefined);
});

const { handleCallback } = require('../src/handlers');

const cb = (data, threadId = 0) => ({
  id: 'cb1', data, from: { id: 42 },
  message: { chat: { id: 42 }, message_id: 1, message_thread_id: threadId },
});

test('/bindings даёт кнопки действий и снятия для stale', async () => {
  resetBindings();
  calls.length = 0;
  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-b1', title: 'Активная' });
  bindings.bind({ chatId: 42, threadId: 141, sessionId: 'session-b2', title: 'Мёртвая' });
  bindings.setStatus('42:141', 'stale');

  await handleCommand('/bindings', '', 42, 7, 'owner');
  const sent = lastSent();
  const buttons = (sent.body.reply_markup.inline_keyboard || []).flat().map((b) => b.callback_data);
  assert.ok(buttons.includes('bd:sync'), 'есть сверка');
  assert.ok(buttons.includes('bd:unbind-here'), 'есть снятие этой темы');
  assert.ok(buttons.includes('bd:alias'), 'есть алиас');
  assert.ok(buttons.includes('bd:unbind:141'), 'есть снятие stale-темы');
  assert.match(sent.body.text, /stale 1/);
});

test('bd:unbind:<тема> снимает привязку кнопкой', async () => {
  resetBindings();
  calls.length = 0;
  bindings.bind({ chatId: 42, threadId: 141, sessionId: 'session-b2', title: 'Мёртвая' });
  bindings.setStatus('42:141', 'stale');

  await handleCallback(cb('bd:unbind:141'));
  assert.equal(bindings.get(42, 141), null);
  assert.match(lastSent().body.text, /Снял привязку с #141/);
});

test('bd:unbind-here снимает привязку текущей темы', async () => {
  resetBindings();
  calls.length = 0;
  bindings.bind({ chatId: 42, threadId: 0, sessionId: 'session-b3', title: 'General' });

  await handleCallback(cb('bd:unbind-here', 0));
  assert.equal(bindings.get(42, 0), null);
  assert.match(lastSent().body.text, /Привязка снята/);
});

test('bd:alias без сессии подсказывает, а не ломается', async () => {
  resetBindings();
  calls.length = 0;
  await handleCallback(cb('bd:alias', 0));
  assert.match(lastSent().body.text, /нет сессии/);
});
