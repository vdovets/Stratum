/**
 * @file test/visibility.test.js
 * @role «Человек здесь»: отметка от плагина push гасит уведомления в тему,
 *       `hidden` возвращает их сразу, /health показывает состояние, карточки не гасятся.
 * @uses src/features/presence, src/features/notifications, src/features/approvals
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-visibility-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ method: String(url).split('/').pop(), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
};

const bindingModel = require('../src/features/bindings');
const notifications = require('../src/features/notifications');
const approvals = require('../src/features/approvals');
const presence = require('../src/features/presence');

bindingModel.bind({ chatId: 42, threadId: 21, sessionId: 'session-vis', title: 'Видимость' });
const sent = () => calls.filter((c) => c.method === 'sendMessage').map((c) => c.body);

/** Поддельный запрос/ответ для routeRequest. */
function request(url, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = url;
  req.headers = { 'content-type': 'application/json' };
  setImmediate(() => {
    req.emit('data', Buffer.from(JSON.stringify(body)));
    req.emit('end');
  });
  let done;
  const finished = new Promise((resolve) => { done = resolve; });
  const res = {
    status: 0, text: '', writableEnded: false,
    writeHead(status) { this.status = status; },
    end(chunk) {
      this.writableEnded = true;
      if (chunk !== undefined) this.text += String(chunk);
      done();
    },
  };
  return { req, res, finished };
}

const tick = (ms = 10) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('окно видимости: свежая отметка молчит, старая — нет, hidden гасит сразу', () => {
  presence.reset();
  assert.equal(presence.quiet(1000), false, 'без отметки уведомления идут');
  presence.seen(1000);
  assert.equal(presence.quiet(1000 + 1000), true);
  assert.equal(presence.quiet(1000 + presence.WINDOW_MS + 1), false, 'протухшая отметка не глушит');
  presence.seen(5000);
  presence.hidden(5100);
  assert.equal(presence.quiet(5200), false, 'вкладку закрыли — тишина кончилась');
  presence.seen(6000);
  assert.equal(presence.quiet(6000), true);
  const state = presence.status(6000);
  assert.equal(state.visible, true);
  assert.equal(state.windowSec, Math.round(presence.WINDOW_MS / 1000));
});

test('маршрут /visibility: отметка от плагина, ответ с состоянием', async () => {
  presence.reset();
  calls.length = 0;
  const { req, res, finished } = request('/visibility', { visible: true });
  approvals.routeRequest(req, res);
  await finished;
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.text).quiet, true);
  assert.equal(presence.quiet(), true);
});

test('пока вкладка видима, уведомление в тему молчит и это видно в счётчике', async () => {
  presence.reset();
  presence.seen();
  calls.length = 0;
  const before = notifications.stats().skippedVisible;
  const result = await notifications.notify({ sessionId: 'session-vis', text: '✅ Ход завершён' });
  assert.deepEqual({ ok: result.ok, skipped: result.skipped, reason: result.reason },
    { ok: true, skipped: true, reason: 'visible' });
  assert.equal(sent().length, 0, 'в тему ничего не ушло');
  assert.equal(notifications.stats().skippedVisible, before + 1);
});

test('вкладка спрятана — уведомление снова уходит', async () => {
  presence.reset();
  presence.hidden();
  calls.length = 0;
  const result = await notifications.notify({ sessionId: 'session-vis', text: '✅ Ход завершён', dedupeKey: 'vis:turn:1' });
  assert.equal(result.ok, true);
  assert.equal(result.reason, undefined);
  assert.equal(sent().length, 1);
});

test('карточки вопросов не гасятся: они ждут ответа, а не взгляда', async () => {
  presence.reset();
  presence.seen();
  calls.length = 0;
  const pending = approvals.askApprovalViaTelegram({ sessionId: 'session-vis', toolName: 'bash' });
  await tick();
  assert.equal(sent().length >= 1, true, 'карточка подтверждения ушла в тему');
  const entry = [...approvals.pendingApprovals.values()].pop();
  entry.resolve('allowed-once', '✅');
  await pending;
});

