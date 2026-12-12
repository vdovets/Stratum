/**
 * @file test/service-topic.test.js
 * @role Служебная тема («Входящие») не превращается в сессию: сообщение в неё не заводит
 *       сессию и не привязывает тему, /open и /rebind отказывают понятным текстом.
 *       Обычная тема по-прежнему заводит сессию с первого сообщения.
 * @uses src/handlers, src/commands, src/tasks, src/features/bindings, src/lib/topics
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-service-topic-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '-100';
process.env.MINIAPP_URL = 'https://example.test/';
// Адресат «Входящие» — так же, как в стеке моста (docs/ingress.md).
process.env.TOPIC_ALIASES = 'inbox=-100:7877';

const { test, beforeEach } = require('node:test');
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
ALLOWED.push('-100');
const bindingModel = require('../src/features/bindings');
const tasks = require('../src/tasks');
const { handleMessage } = require('../src/handlers');
const { handleCommand, bindSessionToTopic } = require('../src/commands');

// Наблюдение за сессией в тесте не запускаем: его цикл держит процесс и ходит в сеть.
const watchers = require('../src/features/watchers');
watchers.sync = () => ({ watchers: 0, targets: 0 });

const CHAT = -100;
const INBOX = 7877;   // поток «Входящие» из TOPIC_ALIASES
const NORMAL = 50;

const sent = () => calls.filter((c) => c.url.includes('/sendMessage'));
const texts = () => sent().map((c) => c.body.text);
const lastText = () => { const t = texts(); return t.length ? t[t.length - 1] : ''; };
const msg = (text, threadId) => ({ chat: { id: CHAT }, from: { id: 42 }, message_thread_id: threadId, text });

beforeEach(() => {
  calls.length = 0;
  tasks.setTurnRunner(null);
  for (const b of bindingModel.list()) bindingModel.unbind(b.chatId, b.threadId);
});

test('«Hi» в «Входящие»: сессия не заводится, ответ — подсказка, имя темы не трогается', async () => {
  let ran = 0;
  tasks.setTurnRunner(async () => { ran++; return { text: 'ок' }; });

  await handleMessage(msg('Hi', INBOX));

  assert.equal(ran, 0, 'ход в служебной теме не начинается — значит и сессии нет');
  assert.match(lastText(), /служебная тема/i);
  assert.match(lastText(), /\/new/, 'подсказка говорит, что делать');
  assert.equal(bindingModel.get(CHAT, INBOX), null, 'запись привязки для «Входящих» не появляется');
  assert.equal(calls.filter((c) => c.url.includes('/editForumTopic')).length, 0, 'тему не переименовываем');
});

test('служебная тема защищена и по имени, без алиаса', async () => {
  let ran = 0;
  tasks.setTurnRunner(async () => { ran++; return { text: 'ок' }; });
  bindingModel.ensureTopic(CHAT, 9, '/workspace');
  bindingModel.touch(bindingModel.keyOf(CHAT, 9), { topicName: 'Входящие' });

  await handleMessage(msg('Hi', 9));

  assert.equal(ran, 0);
  assert.match(lastText(), /служебная тема/i);
});

test('обычная тема с сообщением по-прежнему заводит сессию', async () => {
  const seen = [];
  tasks.setTurnRunner(async (turn) => { seen.push(turn); return { text: 'ок', sid: 'session-normal-1' }; });

  await handleMessage(msg('Hi', NORMAL));

  assert.equal(seen.length, 1, 'первое сообщение обычной темы запускает ход');
  assert.equal(seen[0].text, 'Hi');
  assert.doesNotMatch(texts().join('\n'), /служебная тема/i);
  const rec = bindingModel.get(CHAT, NORMAL);
  assert.ok(rec, 'тема привязана к созданной сессии');
  assert.equal(rec.sessionId, 'session-normal-1');
});

test('/open в «Входящие» отказывает и не ищет сессию', async () => {
  await handleCommand('/open', 'abc', CHAT, INBOX, 'owner', '42');

  assert.match(lastText(), /служебная тема/i);
  assert.match(lastText(), /не привязываю/i);
  assert.equal(calls.filter((c) => !c.url.includes('api.telegram.org')).length, 0, 'в DSH не ходим');
  assert.equal(bindingModel.get(CHAT, INBOX), null);
});

test('/rebind в «Входящие» отказывает, а не просит сначала /open', async () => {
  await handleCommand('/rebind', 'abc', CHAT, INBOX, 'owner', '42');

  assert.match(lastText(), /служебная тема/i);
  assert.doesNotMatch(lastText(), /нет привязки/i);
});

test('bindSessionToTopic не привязывает служебную тему ни по алиасу, ни по имени', async () => {
  const session = { id: 'session-x', title: 'Greeting', cwd: '/workspace' };

  const byAlias = await bindSessionToTopic(CHAT, INBOX, session, {});
  assert.equal(byAlias.ok, false);
  assert.equal(byAlias.error, 'protected');
  assert.equal(bindingModel.get(CHAT, INBOX), null);

  bindingModel.ensureTopic(CHAT, 9, '/workspace');
  bindingModel.touch(bindingModel.keyOf(CHAT, 9), { topicName: 'workspace · Входящие' });
  const byName = await bindSessionToTopic(CHAT, 9, session, {});
  assert.equal(byName.ok, false);
  assert.equal(byName.error, 'protected');
  assert.equal(bindingModel.get(CHAT, 9).sessionId, '');
});

test('execute в служебной теме — последний рубеж: очередь и восстановленные входы не обходят', async () => {
  let ran = 0;
  tasks.setTurnRunner(async () => { ran++; return { text: 'ок' }; });

  await tasks.execute(CHAT, INBOX, 'Hi', { msgId: 0 });

  assert.equal(ran, 0, 'даже прямой вызов execute не начинает ход в служебной теме');
  assert.match(lastText(), /служебная тема/i);
});

test('обычную тему привязка по-прежнему принимает', async () => {
  const res = await bindSessionToTopic(CHAT, NORMAL, { id: 'session-ok', title: 'Greeting', cwd: '/workspace' }, {});
  assert.equal(res.ok, true);
  assert.equal(bindingModel.get(CHAT, NORMAL).sessionId, 'session-ok');
});
