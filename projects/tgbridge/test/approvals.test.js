/**
 * @file test/approvals.test.js
 * @role Подтверждения в теме: карточка с кнопками, ответ кнопкой, снятие карточки
 *   при ответе в вебе (закрытие соединения), тема без привязки.
 * @uses src/features/approvals, src/features/bindings
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
let messageId = 500;
global.fetch = async (url, opts) => {
  const method = String(url).split('/').pop();
  calls.push({ method, body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: ++messageId } }) };
};

const bindingModel = require('../src/features/bindings');
const { askApprovalViaTelegram, pendingApprovals } = require('../src/features/approvals');

const bindings = new Map();
bindingModel.list = () => [...bindings.values()];
function bind(chatId, threadId, sessionId) {
  bindings.set(`${chatId}:${threadId}`, { chatId, threadId, sessionId, status: 'active' });
}

// Карточки — сообщения в тему; строка в General идёт без message_thread_id.
const sent = () => calls.filter((c) => c.method === 'sendMessage' && c.body && c.body.message_thread_id).map((c) => c.body);
const notices = () => calls.filter((c) => c.method === 'sendMessage' && c.body && !c.body.message_thread_id).map((c) => c.body);
const edits = () => calls.filter((c) => c.method === 'editMessageText').map((c) => c.body);

/** id подтверждения из клавиатуры карточки. */
function approvalId(body) {
  return String(body.reply_markup.inline_keyboard[0][0].callback_data).split(':').pop();
}

test('карточка подтверждения: кнопки «Разрешить/Отклонить» и ответ кнопкой', async () => {
  calls.length = 0;
  bind(42, 21, 'session-approval');
  const pending = askApprovalViaTelegram({ sessionId: 'session-approval', toolName: 'bash', reason: 'нужен root' });
  await new Promise((r) => setImmediate(r));
  const card = sent()[0];
  assert.match(card.text, /Агент просит разрешение/);
  assert.match(card.text, /Инструмент: bash/);
  assert.match(card.text, /нужен root/);
  const id = approvalId(card);
  const entry = pendingApprovals.get(id);
  assert.ok(entry, 'подтверждение должно ждать ответа в мосте');
  entry.resolve('allowed-once', '✅ Разрешено вами в Telegram');
  assert.equal(await pending, 'allowed-once');
  assert.match(edits().pop().text, /Разрешено вами в Telegram/);
  assert.deepEqual(edits().pop().reply_markup, { inline_keyboard: [] });
  assert.equal(pendingApprovals.has(id), false);
});

test('ответили в вебе: соединение закрылось — карточка гаснет, исход unavailable', async () => {
  calls.length = 0;
  bind(42, 22, 'session-web-approval');
  const gone = new AbortController();
  const pending = askApprovalViaTelegram({ sessionId: 'session-web-approval', toolName: 'write' }, { signal: gone.signal });
  await new Promise((r) => setImmediate(r));
  assert.equal(sent().length, 1);
  gone.abort();
  assert.equal(await pending, 'unavailable');
  assert.match(edits().pop().text, /Решение принято в вебе/);
});

test('соединение уже закрыто до отправки — карточка не остаётся висеть', async () => {
  calls.length = 0;
  bind(42, 23, 'session-gone');
  const gone = new AbortController();
  gone.abort();
  const outcome = await askApprovalViaTelegram({ sessionId: 'session-gone', toolName: 'bash' }, { signal: gone.signal });
  assert.equal(outcome, 'unavailable');
  assert.match(edits().pop().text, /Решение принято в вебе/);
  assert.equal(pendingApprovals.size, 0);
});

test('тема без привязки — unavailable и ни одного сообщения', async () => {
  calls.length = 0;
  const outcome = await askApprovalViaTelegram({ sessionId: 'session-unknown', toolName: 'bash' });
  assert.equal(outcome, 'unavailable');
  assert.equal(sent().length, 0);
});
