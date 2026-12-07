/**
 * @file test/parity.test.js
 * @role Тест паритета этапа 5: сценарии S1–S9 ТЗ на фейковом хосте — один поток
 *       событий журнала и одна тема, проверяется последовательность того, что
 *       человек видит в Telegram.
 * @uses src/features/watchers, src/features/notifications, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-parity-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');

// Telegram подменён: каждая отправка попадает в журнал с методом и телом.
// Тело у sendPhoto — multipart (FormData), у остальных — JSON: разбираем только JSON.
const calls = [];
function bodyOf(opts) {
  if (!opts || !opts.body) return null;
  try { return JSON.parse(opts.body); } catch { return { multipart: true }; }
}
global.fetch = async (url, opts) => {
  const method = String(url).split('/').pop();
  calls.push({ method, body: bodyOf(opts) });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: calls.length } }) };
};

const bindingModel = require('../src/features/bindings');
const notifications = require('../src/features/notifications');
const { createWatchers } = require('../src/features/watchers');

const tick = (ms = 10) => new Promise((resolve) => { setTimeout(resolve, ms); });

function waitFor(check, timeoutMs = 1200) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const step = () => {
      let value;
      try { value = check(); } catch (e) { return reject(e); }
      if (value) return resolve(value);
      if (Date.now() - started > timeoutMs) return reject(new Error('waitFor: таймаут'));
      setTimeout(step, 5);
    };
    step();
  });
}

function messages() {
  return calls.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '');
}

function resetBindings() {
  for (const b of bindingModel.list()) bindingModel.unbind(b.chatId, b.threadId);
}

function event(seq, type, data, time = Date.now()) {
  return { type: 'event', event: { type, seq, data, time } };
}

/** Фейковый хост: follow отдаёт snapshot, дальше тест сам двигает кадры. */
function makeHost(extra = {}) {
  const api = {
    handler: null,
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, options) => {
      api.handler = onFrame;
      onFrame({ type: 'snapshot', cursor: 0 });
      return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error('aborted'));
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async (endpoint) => {
      if (endpoint === 'session/attachment') return { data: Buffer.from('fake-image').toString('base64') };
      return { records: [] };
    },
    state: async () => ({ pendingInput: [] }),
    ...extra,
  };
  return api;
}

async function start(t, sessionId) {
  resetBindings();
  calls.length = 0;
  notifications.reset();
  const api = makeHost();
  const w = createWatchers({
    getApi: async () => api,
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async () => {},
  });
  t.after(() => w.stopAll());
  bindingModel.bind({ chatId: 42, threadId: 7, sessionId, title: 'Parity' });
  w.sync();
  await waitFor(() => api.handler);
  return { api, w };
}

test('паритет S1 + S8: веб-реплика, ответ, план — всё в одной теме по порядку', async (t) => {
  const { api } = await start(t, 'session-s1');
  api.handler(event(1, 'turn/start', { turn: 1 }));
  api.handler(event(2, 'user/message', { id: 'm2', message: { content: [{ type: 'text', text: 'сделай отчёт' }] } }));
  api.handler(event(3, 'todo/write', { todos: [{ content: 'Собрать данные', status: 'completed' }, { content: 'Написать отчёт', status: 'in_progress' }] }));
  api.handler(event(4, 'assistant/message', { id: 'a4', message: { content: [{ type: 'text', text: 'отчёт готов' }] } }));
  api.handler(event(5, 'turn/end', { turn: 1, reason: { kind: 'completed' } }));
  await waitFor(() => messages().length >= 4);
  await tick(20);
  const texts = messages();
  assert.match(texts[0], /^👤 \(веб\) сделай отчёт/, 'S1: реплика из веба');
  assert.match(texts[1], /^📋 План: 2 пункта/, 'S8: план строкой');
  assert.match(texts[2], /^🤖 \(веб\) отчёт готов/, 'S1: ответ агента');
  assert.match(texts[3], /^✅ Ход завершён/, 'S9 (класс Б): конец веб-хода с превью');
  assert.match(texts[3], /«отчёт готов»/);
});

test('паритет S6 + S7: фото из веба и результат present', async (t) => {
  const { api } = await start(t, 'session-s6');
  api.handler(event(1, 'turn/start', { turn: 1 }));
  api.handler(event(2, 'user/message', {
    id: 'm2',
    content: [
      { type: 'text', text: 'вот скриншот' },
      { type: 'image', attachment: { attachmentId: 'att-1', mediaType: 'image/png', name: 'screen.png' } },
    ],
  }));
  api.handler(event(3, 'tool/call', { name: 'present', arguments: JSON.stringify({ files: [{ path: 'docs/report.md' }] }) }));
  api.handler(event(4, 'turn/end', { turn: 1, reason: { kind: 'completed' } }));
  await waitFor(() => calls.some((c) => c.method === 'sendPhoto'));
  await waitFor(() => messages().some((m) => m.startsWith('📦 Результат')));
  const texts = messages();
  assert.match(texts[0], /^👤 \(веб\) вот скриншот/, 'S6: текст реплики');
  // sendPhoto уходит multipart-ом: проверяем сам факт одного фото в теме, а не поля.
  assert.equal(calls.filter((c) => c.method === 'sendPhoto').length, 1, 'S6: ровно одно фото');
  const result = calls.find((c) => c.method === 'sendMessage' && (c.body.text || '').startsWith('📦 Результат')).body;
  assert.match(result.text, /docs\/report\.md|report\.md/);
  assert.ok(Array.isArray(result.reply_markup.inline_keyboard), 'S7: кнопка «📎» под результатом');
});

test('паритет S9: ход упал — строка класса А, ход из Telegram молчит', async (t) => {
  const { api, w } = await start(t, 'session-s9');
  api.handler(event(1, 'turn/start', { turn: 1 }));
  api.handler(event(2, 'turn/end', { turn: 1, reason: { kind: 'error', error: { message: 'лимит токенов', code: 'QUOTA' } } }));
  await waitFor(() => messages().some((m) => m.startsWith('⚠️ Ход прерван')));
  assert.match(messages().find((m) => m.startsWith('⚠️ Ход прерван')), /лимит токенов/);

  // Ход из Telegram: ответ уже в теме, уведомления быть не должно.
  const before = messages().length;
  w.setTelegramTurn('session-s9', true);
  api.handler(event(3, 'turn/start', { turn: 2 }));
  api.handler(event(4, 'turn/end', { turn: 2, reason: { kind: 'completed' } }));
  await tick(40);
  assert.equal(messages().length, before, 'ход из Telegram не порождает уведомлений');
});
