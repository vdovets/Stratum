/**
 * @file test/topic-target.test.js
 * @role Задание 2026-12-12: адресат уведомления по имени темы (`TOPIC_ALIASES`) —
 *       разбор строки, приоритет «target → привязка → Алерты», ошибка на
 *       неизвестное имя вместо тихого ухода в «Алерты».
 * @uses src/lib/topic-address, src/features/notifications, src/features/bindings
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-target-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
// Правильные записи — `inbox` и `касса`; три битые должны попасть в skipped.
process.env.TOPIC_ALIASES = 'inbox=-100777:55,касса=-100777:56,мусор,x=abc:1,y=-100:zz';

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url, opts) => {
  calls.push({ method: String(url).split('/').pop(), body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
};

const { parseTopicAliases, resolveTarget } = require('../src/lib/topic-address');
const config = require('../src/config');
// Белый список чатов: пустой ALLOWED значит «списка нет» (fail-open), поэтому задаём.
config.ALLOWED.push('-100777', '-100111', '-100222', '-100900');
const notifications = require('../src/features/notifications');
const bindingModel = require('../src/features/bindings');
const alertsModule = require('../src/features/alerts');

let alerts = [];
alertsModule.postAlert = async (text) => { alerts.push(text); return true; };

function reset() {
  calls.length = 0;
  alerts = [];
  notifications.reset();
}
function sent() {
  return calls.filter((c) => c.method === 'sendMessage').map((c) => c.body);
}
function unbindAll() {
  for (const b of bindingModel.list()) bindingModel.unbind(b.chatId, b.threadId);
}

test('разбор TOPIC_ALIASES: годные записи — в map, битые — в skipped', () => {
  const { map, skipped } = parseTopicAliases(process.env.TOPIC_ALIASES);
  assert.equal(map.size, 2);
  assert.deepEqual(map.get('inbox'), { chatId: '-100777', threadId: 55 });
  assert.deepEqual(map.get('касса'), { chatId: '-100777', threadId: 56 });
  assert.equal(skipped.length, 3);
});

test('пустая строка — пустой map, без ошибок', () => {
  const { map, skipped } = parseTopicAliases('');
  assert.equal(map.size, 0);
  assert.equal(skipped.length, 0);
});

test('resolveTarget: имя, объект, пусто', () => {
  const map = parseTopicAliases('inbox=-100777:55').map;
  assert.deepEqual(resolveTarget('inbox', map).topic, { chatId: '-100777', threadId: 55, name: 'inbox' });
  assert.deepEqual(resolveTarget({ chatId: -1001, threadId: 7 }, map).topic, { chatId: '-1001', threadId: 7, name: null });
  assert.equal(resolveTarget(undefined, map).topic, null);
});

test('resolveTarget: неизвестное имя и пустой chatId — ошибка', () => {
  const map = parseTopicAliases('inbox=-100777:55').map;
  assert.equal(resolveTarget('nope', map).ok, false);
  assert.equal(resolveTarget({ threadId: 3 }, map).ok, false);
  assert.equal(resolveTarget({ chatId: 'abc' }, map).ok, false);
});

test('notify по имени темы шлёт в эту тему, «Алерты» не трогает', async () => {
  reset();
  const result = await notifications.notify({ target: 'inbox', text: 'событие' });
  assert.equal(result.ok, true);
  const [body] = sent();
  assert.equal(body.chat_id, '-100777');
  assert.equal(body.message_thread_id, 55);
  assert.equal(alerts.length, 0);
});

test('notify по явному объекту адресата работает без привязки', async () => {
  reset();
  const result = await notifications.notify({ target: { chatId: '-100900', threadId: 4 }, text: 'событие' });
  assert.equal(result.ok, true);
  const [body] = sent();
  assert.equal(body.chat_id, '-100900');
  assert.equal(body.message_thread_id, 4);
});

test('адресат важнее привязки сессии', async () => {
  reset();
  unbindAll();
  bindingModel.bind({ chatId: '-100111', threadId: 9, sessionId: 'session-a', title: 'A' });
  await notifications.notify({ sessionId: 'session-a', target: 'inbox', text: 'событие' });
  const [body] = sent();
  assert.equal(body.chat_id, '-100777');
  unbindAll();
});

test('неизвестная тема — ошибка, а не тихий уход в «Алерты»', async () => {
  reset();
  const result = await notifications.notify({ target: 'нема', text: 'событие', dedupeKey: 'ev-1' });
  assert.equal(result.ok, false);
  assert.match(result.error, /неизвестная тема/);
  assert.equal(sent().length, 0);
  assert.equal(alerts.length, 0);
  // Ключ дедупа не съеден: исправленный адресат должен пройти с тем же ключом.
  const second = await notifications.notify({ target: 'inbox', text: 'событие', dedupeKey: 'ev-1' });
  assert.equal(second.ok, true);
});

test('без адресата поведение прежнее: привязка сессии', async () => {
  reset();
  unbindAll();
  bindingModel.bind({ chatId: '-100222', threadId: 3, sessionId: 'session-b', title: 'B' });
  await notifications.notify({ sessionId: 'session-b', text: 'ход завершён' });
  const [body] = sent();
  assert.equal(String(body.chat_id), '-100222');
  unbindAll();
});

test('контракт предпосылки: {topic: "inbox"} работает как имя', async () => {
  reset();
  const result = await notifications.notify({ target: { topic: 'inbox' }, text: 'событие' });
  assert.equal(result.ok, true);
  const [body] = sent();
  assert.equal(body.chat_id, '-100777');
});

test('чат не из белого списка — отказ', async () => {
  reset();
  const result = await notifications.notify({ target: { chatId: '-100999', threadId: 1 }, text: 'событие' });
  assert.equal(result.ok, false);
  assert.match(result.error, /чат не разрешён/);
  assert.equal(sent().length, 0);
});

test('POST /notify: неизвестная тема — ok:false и причина в теле', async () => {
  reset();
  const { EventEmitter } = require('node:events');
  const req = new EventEmitter();
  req.method = 'POST';
  let payload = '';
  const res = { writeHead(code) { this.code = code; }, end(body) { payload = body; } };
  const promise = notifications.handleNotifyRequest(req, res);
  req.emit('data', JSON.stringify({ target: 'нема', text: 'событие' }));
  req.emit('end');
  await promise;
  const body = JSON.parse(payload);
  assert.equal(body.ok, false);
  assert.match(body.error, /неизвестная тема/);
  assert.equal(sent().length, 0);
});
