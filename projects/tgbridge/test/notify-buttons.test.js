/**
 * @file test/notify-buttons.test.js
 * @role Кнопки в уведомлении и решение по событию: inline_keyboard уходит в
 *       sendMessage, решение пишется файлом рядом с карантином.
 * @uses src/features/notifications, src/lib/decisions
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-buttons-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.TOPIC_ALIASES = 'inbox=-100777:55';

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ method: String(url).split('/').pop(), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
};

const notifications = require('../src/features/notifications');
const { recordDecision, readDecision } = require('../src/lib/decisions');

const sent = () => calls.filter((c) => c.method === 'sendMessage').map((c) => c.body);

test('кнопки уходят как inline_keyboard', async () => {
  calls.length = 0;
  notifications.reset();
  const result = await notifications.notify({
    target: { chatId: '-100777', threadId: 55 },
    text: 'Событие: заявка с сайта',
    buttons: [{ text: 'Разобрать', data: 'ev:abc:take' }, { text: 'Отклонить', data: 'ev:abc:drop' }],
  });
  assert.equal(result.ok, true);
  const [body] = sent();
  assert.deepEqual(body.reply_markup.inline_keyboard, [
    [{ text: 'Разобрать', callback_data: 'ev:abc:take' }],
    [{ text: 'Отклонить', callback_data: 'ev:abc:drop' }],
  ]);
});

test('без кнопок клавиатуры нет', async () => {
  calls.length = 0;
  notifications.reset();
  await notifications.notify({ target: 'inbox', text: 'просто текст' });
  const [body] = sent();
  assert.equal(body.reply_markup, undefined);
});

test('мусор в кнопках не ломает отправку', async () => {
  calls.length = 0;
  notifications.reset();
  const result = await notifications.notify({ target: 'inbox', text: 'текст', buttons: [{}, { text: 'ok', data: 'ev:1:take' }] });
  assert.equal(result.ok, true);
  const [body] = sent();
  assert.equal(body.reply_markup.inline_keyboard.length, 1);
});

test('решение по событию пишется файлом', () => {
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-dec-'));
  const saved = recordDecision({ workdir, id: 'ev-123', action: 'take', by: '42' });
  assert.equal(saved.ok, true);
  assert.ok(saved.path.endsWith('ev-123.json'));
  const back = readDecision(workdir, 'ev-123');
  assert.equal(back.action, 'take');
  assert.equal(back.by, '42');
});

test('повторное решение перезаписывает, а не плодит файлы', () => {
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-dec2-'));
  recordDecision({ workdir, id: 'ev-9', action: 'take' });
  recordDecision({ workdir, id: 'ev-9', action: 'drop' });
  const files = fs.readdirSync(path.join(workdir, 'inbox', 'decisions'));
  assert.equal(files.length, 1);
  assert.equal(readDecision(workdir, 'ev-9').action, 'drop');
});

test('решение одноразовое: второе нажатие не переворачивает', () => {
  const { applyEventDecision } = require('../src/lib/decisions');
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-dec3-'));
  const first = applyEventDecision({ workdir, id: 'ev-77', action: 'take', by: '42' });
  assert.equal(first.ok, true);
  const second = applyEventDecision({ workdir, id: 'ev-77', action: 'drop', by: '42' });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'already');
  assert.equal(readDecision(workdir, 'ev-77').action, 'take');
});

test('разные id не схлопываются в один файл', () => {
  const { applyEventDecision, readDecision } = require('../src/lib/decisions');
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-dec4-'));
  applyEventDecision({ workdir, id: 'ev 1', action: 'take' });
  applyEventDecision({ workdir, id: 'ev/1', action: 'drop' });
  const files = fs.readdirSync(path.join(workdir, 'inbox', 'decisions'));
  assert.equal(files.length, 2);
  assert.equal(readDecision(workdir, 'ev 1').action, 'take');
  assert.equal(readDecision(workdir, 'ev/1').action, 'drop');
});
