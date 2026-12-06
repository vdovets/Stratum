/**
 * @file test/files.test.js
 * @role Паритет файлов и ссылок: фото из веба/PWA в тему, `present` → кнопки «📎»,
 *       кнопка «Открыть в вебе», отправка изображения через sendPhoto.
 * @uses src/features/watchers, src/features/bindings, src/lib/telegram
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-files-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.MINIAPP_URL = 'https://example.test/';

const test = require('node:test');
const assert = require('node:assert/strict');
const bindings = require('../src/features/bindings');
const { createWatchers } = require('../src/features/watchers');

function waitFor(check, timeoutMs = 800) {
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

function makeApi(overrides = {}) {
  const api = {
    handler: null,
    calls: [],
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, options) => {
      api.handler = onFrame;
      onFrame({ type: 'snapshot', cursor: 10 });
      return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error('aborted'));
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async (endpoint, args) => {
      api.calls.push({ endpoint, args });
      return { data: 'aGVsbG8=', attachment: { mediaType: 'image/png' } };
    },
    ...overrides,
  };
  return api;
}

function makeWatchers(api, options = {}) {
  const sent = [];
  const buttons = [];
  const images = [];
  const manager = createWatchers({
    getApi: async () => api,
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); return { ok: true }; },
    sendButtons: async (chatId, threadId, text, markup) => {
      buttons.push({ chatId, threadId, text, markup });
      return { ok: true };
    },
    sendImage: async (chatId, threadId, data, mediaType, name) => {
      images.push({ chatId, threadId, data, mediaType, name });
      return true;
    },
    delay: async () => {},
    log: { log() {}, error() {} },
    notifyGeneral: async () => {},
    ...options,
  });
  return { w: manager, sent, buttons, images };
}

function resetBindings() {
  for (const b of bindings.list()) bindings.unbind(b.chatId, b.threadId);
}

const imageMessage = (seq) => ({
  type: 'event',
  event: {
    type: 'user/message', seq,
    data: {
      id: 'm' + seq,
      content: [{
        type: 'image',
        attachment: { attachmentId: 'sha256:abc', mediaType: 'image/png', bytes: 120, width: 10, height: 10, name: 'shot.png' },
      }],
    },
  },
});

const presentCall = (seq, files) => ({
  type: 'event',
  event: { type: 'tool/call', seq, data: { callId: 'c' + seq, name: 'present', arguments: JSON.stringify({ files }) } },
});

const turnEnd = (seq) => ({ type: 'event', event: { type: 'turn/end', seq, data: {} } });

test('скриншот из веба/PWA уходит в тему фото', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, images } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-img', title: 'Img' });
  w.sync();
  await waitFor(() => api.handler);
  api.handler(imageMessage(11));
  await waitFor(() => images.length === 1);
  assert.deepEqual(api.calls[0].endpoint, 'session/attachment');
  assert.equal(api.calls[0].args.request.sessionId, 'session-img');
  assert.equal(images[0].chatId, 42);
  assert.equal(images[0].threadId, 7);
  assert.equal(images[0].mediaType, 'image/png');
  // повторный кадр с тем же вложением не дублируется
  api.handler(imageMessage(12));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(images.length, 1);
});

test('present: после хода — сообщение с кнопками «📎», без повторов', async (t) => {
  resetBindings();
  const api = makeApi();
  const { w, buttons } = makeWatchers(api);
  t.after(() => w.stopAll());

  bindings.bind({ chatId: 42, threadId: 7, sessionId: 'session-present', title: 'P' });
  w.sync();
  await waitFor(() => api.handler);
  api.handler(presentCall(11, [{ path: 'docs/questions.md' }, { path: 'inbox/report.xlsx' }]));
  api.handler(turnEnd(12));
  await waitFor(() => buttons.length === 1);
  assert.match(buttons[0].text, /Результат: questions\.md, report\.xlsx/);
  const rows = buttons[0].markup.inline_keyboard;
  assert.deepEqual(rows[0], [{ text: '📎 questions.md', callback_data: 'file:docs/questions.md' }]);
  assert.equal(rows.length, 2);
  // второй turn/end без новых present — тишина
  api.handler(turnEnd(13));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(buttons.length, 1);
});

test('кнопка «Открыть в вебе» ведёт на ту же сессию', async () => {
  const { keyboard } = require('../src/lib/telegram');
  const { MINIAPP } = require('../src/config');
  const withSession = keyboard(42, 'session-abc');
  const link = withSession.inline_keyboard.flat().find((b) => /Открыть в вебе/.test(b.text));
  assert.ok(link);
  assert.equal(link.url, `${MINIAPP}${MINIAPP.includes('?') ? '&' : '?'}session=session-abc`);
  const plain = keyboard(42);
  assert.equal(plain.inline_keyboard.flat().some((b) => /Открыть в вебе/.test(b.text)), false);
});

test('изображение отправляется через sendPhoto с байтами', async () => {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: opts.body });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  try {
    const { sendImageBase64 } = require('../src/lib/telegram');
    const ok = await sendImageBase64(42, 7, 'aGVsbG8=', 'image/png', 'shot.png');
    assert.equal(ok, true);
    assert.match(calls[0].url, /\/sendPhoto$/);
    assert.ok(calls[0].body instanceof FormData);
  } finally {
    global.fetch = original;
  }
});
