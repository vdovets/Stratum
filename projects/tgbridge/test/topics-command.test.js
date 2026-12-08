/**
 * @file test/topics-command.test.js
 * @role Тесты проводки каталога и дашборда: /topics, разделы и поиск, кнопки tp:*
 *       правят то же сообщение, устаревший callback отвечает подсказкой, меню
 *       закрепляется в General и пересоздаётся после удаления (T-160…T-166, T-176).
 * @uses src/commands, src/handlers, src/store, src/features/bindings
 * @invariants Telegram подменён fetch-заглушкой, сети и реальных сообщений нет.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-topics-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890';
process.env.ALLOWED_USERS = '42:owner';
process.env.BRIDGE_STATE_FILE = path.join(WORK, 'state.json');
process.env.WORKDIR = WORK;

const test = require('node:test');
const assert = require('node:assert/strict');

const CHAT = -1001234567890;
const calls = [];
let editResponse = () => ({ ok: true, result: true });
let nextMessageId = 900;
let pinOk = true;

global.fetch = async (url, options = {}) => {
  const method = String(url).split('/').pop();
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ method, body });
  if (method === 'editMessageText') {
    return { ok: true, json: async () => editResponse(body) };
  }
  if (method === 'sendMessage') {
    nextMessageId += 1;
    return { ok: true, json: async () => ({ ok: true, result: { message_id: nextMessageId } }) };
  }
  if (method === 'pinChatMessage' && !pinOk) {
    return { ok: true, json: async () => ({ ok: false, description: 'Bad Request: not enough rights to pin a message' }) };
  }
  return { ok: true, json: async () => ({ ok: true, result: true }) };
};

const { ALLOWED } = require('../src/config');
ALLOWED.push(String(CHAT));   // в тесте чат разрешён явно: боевой bridge.env мог не смонтироваться
const { handleCommand } = require('../src/commands');
const { handleCallback } = require('../src/handlers');
const { state } = require('../src/store');

function seed(records) {
  state.bindings = {};
  state.topicsPin = undefined;
  state.dashboard = undefined;
  for (const rec of records) {
    state.bindings[`${CHAT}:${rec.threadId}`] = {
      sessionId: rec.sessionId || `session-${rec.threadId + 1}`,
      title: rec.title,
      area: rec.area === undefined ? WORK : rec.area,
      topicName: rec.topicName || `workspace · ${rec.title}`,
      status: rec.status || 'active',
      primary: true,
      boundAt: 1,
      checkedAt: 0,
      lastError: rec.lastError || '',
      notifiedAt: 0,
    };
  }
}

function topics() {
  return calls.filter((c) => c.method === 'sendMessage' || c.method === 'editMessageText');
}

function lastText() {
  const list = topics();
  return String((list[list.length - 1] || {}).body?.text || '');
}

function keyboard(method) {
  const call = [...calls].reverse().find((c) => c.method === method);
  return call && call.body.reply_markup ? call.body.reply_markup.inline_keyboard.flat() : [];
}

function callback(data, extra = {}) {
  return {
    id: 'cb-1',
    data,
    from: { id: 42 },
    message: {
      chat: { id: CHAT }, message_id: 777, message_thread_id: 0, ...(extra.message || {}),
    },
  };
}

const BASE = [
  { threadId: 0, title: 'General', topicName: 'General' },
  { threadId: 10, title: 'Сверка' },
  { threadId: 11, title: 'Push-уведомления' },
  { threadId: 12, title: 'Аудит меню', status: 'stale', lastError: 'archived' },
];

test.beforeEach(() => {
  calls.length = 0;
  editResponse = () => ({ ok: true, result: true });
  pinOk = true;
  seed(BASE);
});

test('/topics в General: меню с разделами, меню закреплено, state.topicsPin запомнен (T-160, T-176)', async () => {
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  const sent = calls.find((c) => c.method === 'sendMessage');
  assert.ok(sent, 'меню отправлено');
  assert.equal(sent.body.chat_id, CHAT);
  assert.match(sent.body.text, /^🗂 Папки тем/);
  assert.match(sent.body.text, /2 активные · 1 в архиве/);
  assert.match(sent.body.text, /1 служебная/);
  const buttons = keyboard('sendMessage').map((b) => b.callback_data);
  assert.ok(buttons.includes('tp:list:active:1'));
  assert.ok(buttons.includes('tp:list:archive:1'));
  assert.ok(buttons.includes('tp:areas'));
  assert.ok(buttons.includes('tp:find'));
  const pin = calls.find((c) => c.method === 'pinChatMessage');
  assert.ok(pin, 'меню закреплено в General');
  assert.equal(pin.body.chat_id, CHAT);
  assert.equal(state.topicsPin.messageId, pin.body.message_id);
});

test('повторный /topics в General отвечает новым сообщением: старое меню открепляется, новое закрепляется (T-156)', async () => {
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  const firstPin = calls.find((c) => c.method === 'pinChatMessage');
  calls.length = 0;
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 1, 'команда отвечает новым сообщением, а не молчаливой правкой');
  const pinIdx = calls.findIndex((c) => c.method === 'pinChatMessage');
  const unpin = calls.find((c) => c.method === 'unpinChatMessage');
  const unpinIdx = calls.findIndex((c) => c.method === 'unpinChatMessage');
  assert.ok(unpin, 'старое меню открепляется, чтобы не копились пины');
  assert.ok(pinIdx >= 0 && pinIdx < unpinIdx, 'сначала закрепляем новое, затем открепляем старое');
  assert.equal(unpin.body.message_id, firstPin.body.message_id);
  const pin = calls.find((c) => c.method === 'pinChatMessage');
  assert.ok(pin, 'новое меню закрепляется');
  assert.notEqual(pin.body.message_id, firstPin.body.message_id);
  assert.equal(calls.filter((c) => c.method === 'editMessageText').length, 0, 'старое сообщение не правим');
  assert.equal(state.topicsPin.messageId, pin.body.message_id);
});

test('если закрепить новое не удалось, старое меню и state не трогаем', async () => {
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  const before = state.topicsPin.messageId;
  pinOk = false;
  calls.length = 0;
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  assert.equal(calls.filter((c) => c.method === 'unpinChatMessage').length, 0, 'старое не открепляем');
  assert.equal(state.topicsPin.messageId, before, 'state остаётся на закреплённом меню');
  pinOk = true;
});

test('/topics archive в General отвечает новым сообщением и пин не трогает', async () => {
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  calls.length = 0;
  await handleCommand('/topics', 'archive', CHAT, 0, 'owner');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1);
  assert.equal(calls.filter((c) => c.method === 'pinChatMessage').length, 0, 'списки не закрепляем');
  assert.equal(calls.filter((c) => c.method === 'unpinChatMessage').length, 0);
});

test('кнопка «Темы» на самом дашборде не перерисовывает его', async () => {
  seed(BASE);
  state.dashboard = { chatId: CHAT, messageId: 500, pinned: true };
  await handleCallback(callback('tp:menu', { message: { message_id: 500 } }));
  assert.equal(calls.filter((c) => c.method === 'editMessageText').length, 0, 'дашборд не тронут');
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 1, 'каталог пришёл новым сообщением');
  assert.match(String(sent[0].body.text), /Папки тем/);
});

test('/topics в обычной теме меню не закрепляет', async () => {
  await handleCommand('/topics', '', CHAT, 10, 'owner');
  assert.equal(calls.filter((c) => c.method === 'pinChatMessage').length, 0);
  assert.match(lastText(), /Папки тем/);
});

test('/topics archive: только архивные темы, одной кнопкой на тему (T-161)', async () => {
  await handleCommand('/topics', 'archive', CHAT, 0, 'owner');
  const text = lastText();
  assert.match(text, /🗂 Архив · 1/);
  const urls = keyboard('sendMessage').filter((b) => b.url).map((b) => b.url);
  assert.deepEqual(urls, ['https://t.me/c/1234567890/12']);
});

test('/topics проекты и поиск по подстроке (T-162)', async () => {
  seed([
    ...BASE,
    { threadId: 13, title: 'Крипто-свечи', area: path.join(WORK, 'projects/crypto') },
    { threadId: 14, title: 'Без области', area: '' },
  ]);
  await handleCommand('/topics', 'проекты', CHAT, 0, 'owner');
  assert.match(lastText(), /📁 Проекты/);
  const areas = keyboard('sendMessage').map((b) => b.text);
  assert.ok(areas.some((t) => /crypto/.test(t)));
  assert.ok(areas.some((t) => /без области/.test(t)));

  await handleCommand('/topics', 'сверк', CHAT, 0, 'owner');
  assert.match(lastText(), /🔎 «сверк» · 1/);
  const urls = keyboard('sendMessage').filter((b) => b.url).map((b) => b.url);
  assert.deepEqual(urls, ['https://t.me/c/1234567890/10']);
});

test('/topics <пусто в поиске>: честная подсказка, без выдуманных тем', async () => {
  await handleCommand('/topics', 'нет-такой-темы', CHAT, 0, 'owner');
  assert.match(lastText(), /Ничего не нашлось/);
  assert.match(lastText(), /Попробуйте другую часть названия/);
});

test('кнопка tp:list:archive:1 правит то же сообщение, новых сообщений нет', async () => {
  await handleCallback(callback('tp:list:archive:1'));
  const edits = calls.filter((c) => c.method === 'editMessageText');
  assert.equal(edits.length, 1);
  assert.equal(edits[0].body.message_id, 777);
  assert.match(edits[0].body.text, /🗂 Архив · 1/);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0);
  const urls = keyboard('editMessageText').filter((b) => b.url).map((b) => b.url);
  assert.deepEqual(urls, ['https://t.me/c/1234567890/12']);
});

test('страницы: >20 тем, вторая страница по кнопке (T-164)', async () => {
  seed(Array.from({ length: 25 }, (_, i) => ({ threadId: i + 1, title: `Тема ${i + 1}`, status: 'stale' })));
  await handleCommand('/topics', 'archive', CHAT, 0, 'owner');
  assert.match(lastText(), /Страница 1 из 2/);
  const next = keyboard('sendMessage').find((b) => b.text === '➡️');
  assert.ok(next, 'есть кнопка следующей страницы');
  assert.equal(next.callback_data, 'tp:list:archive:2');
  await handleCallback(callback(next.callback_data));
  assert.match(lastText(), /Страница 2 из 2/);
});

test('устаревший callback: «Список устарел — /topics», без падения (T-165)', async () => {
  await handleCallback(callback('tp:list:ghost:1'));
  const answer = calls.find((c) => c.method === 'answerCallbackQuery');
  assert.ok(answer);
  assert.match(String(answer.body.text), /Список устарел — \/topics/);
  assert.equal(calls.filter((c) => c.method === 'editMessageText').length, 0);
});

test('меню удалили: callback пересоздаёт сообщение и закрепляет заново (T-176)', async () => {
  await handleCommand('/topics', '', CHAT, 0, 'owner');
  const firstPin = calls.find((c) => c.method === 'pinChatMessage');
  editResponse = () => ({ ok: false, description: 'Bad Request: message to edit not found' });
  calls.length = 0;
  await handleCallback(callback('tp:menu'));
  assert.equal(calls.filter((c) => c.method === 'editMessageText').length, 1);
  const sent = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sent.length, 1, 'каталог пересоздан');
  const pin = calls.find((c) => c.method === 'pinChatMessage');
  assert.ok(pin, 'пересозданное меню закреплено');
  assert.notEqual(pin.body.message_id, firstPin.body.message_id);
  assert.equal(state.topicsPin.messageId, pin.body.message_id);
});

test('кнопка «Найти тему» показывает подсказку, а не пустой список', async () => {
  await handleCallback(callback('tp:find'));
  assert.match(lastText(), /Поиск темы/);
  assert.match(lastText(), /\/topics <часть названия>/);
});

test('viewer видит каталог (только чтение), кнопки не меняют state и не закрепляют', async () => {
  const before = JSON.stringify(state.bindings);
  await handleCommand('/topics', '', CHAT, 0, 'viewer');
  assert.match(lastText(), /Папки тем/);
  assert.equal(JSON.stringify(state.bindings), before, 'каталог ничего не меняет');
  assert.equal(calls.filter((c) => c.method === 'pinChatMessage').length, 0, 'viewer не закрепляет меню');
  assert.equal(state.topicsPin, undefined);
});

test('/dashboard без права закрепить: честный ответ, а не «закреплён»', async () => {
  pinOk = false;
  await handleCommand('/dashboard', '', CHAT, 0, 'owner');
  assert.match(lastText(), /закрепить не удалось/);
  assert.ok(!/закреплён в General\. Обновляется/.test(lastText()));
  assert.ok(state.dashboard && state.dashboard.messageId, 'дашборд создан');
});

test('кнопки дашборда: теги — облако, неизвестное действие — честный ответ', async () => {
  await handleCallback(callback('dash:tags'));
  // С 1.18.0 кнопка дашборда открывает облако тегов с counts и кнопками.
  assert.match(lastText(), /🏷 Теги/);
  await handleCallback(callback('dash:unknown'));
  assert.match(lastText(), /Не знаю такое действие/);
});

// --- окно тегов: команды и кнопки (задание 3, T-205, T-206, T-209) ----------

test('T-205: /find #тег открывает ту же страницу, что /tags <тег>', async () => {
  await handleCommand('/tag', 'проект', CHAT, 10, 'owner', '42');
  calls.length = 0;
  await handleCommand('/find', '#проект', CHAT, 10, 'owner', '42');
  const byFind = lastText();
  assert.match(byFind, /^🏷 #проект/);
  calls.length = 0;
  await handleCommand('/tags', 'проект', CHAT, 10, 'owner', '42');
  assert.equal(lastText(), byFind, 'страница одна на оба входа');
});

test('T-206: /tags в General — облако с counts и кнопками на теги', async () => {
  await handleCommand('/tag', 'проект', CHAT, 10, 'owner', '42');
  await handleCommand('/tag', 'todo', CHAT, 10, 'owner', '42');
  calls.length = 0;
  await handleCommand('/tags', '', CHAT, 0, 'owner', '42');
  assert.match(lastText(), /^🏷 Теги/);
  assert.match(lastText(), /Ручных меток: 2/);
  const buttons = keyboard('sendMessage');
  assert.ok(buttons.some((b) => b.callback_data && b.callback_data.startsWith('tag:h:')), 'тег — кнопкой');
  assert.ok(buttons.some((b) => b.callback_data === 'tag:cloud'), 'есть «Обновить»');
  assert.ok(buttons.some((b) => b.url && b.url.endsWith('/tags.html')), 'есть ссылка на портал');
});

test('T-209: кнопка облака открывает страницу тега, подменённый ключ — честный ответ', async () => {
  await handleCommand('/tag', 'проект', CHAT, 10, 'owner', '42');
  await handleCommand('/tags', '', CHAT, 0, 'owner', '42');
  const btn = keyboard('sendMessage').find((b) => b.callback_data && b.callback_data.startsWith('tag:h:'));
  assert.ok(btn, 'кнопка тега в облаке');
  calls.length = 0;
  await handleCallback(callback(btn.callback_data));
  assert.match(lastText(), /^🏷 #проект/);

  calls.length = 0;
  await handleCallback(callback('tag:h:zzzzzz'));
  const answer = calls.find((c) => c.method === 'answerCallbackQuery');
  assert.ok(answer, 'callback отвечен');
  assert.match(answer.body.text, /Теги обновились/);
});

// --- T-203/T-204: ответ без кнопок не отправляет reply_markup:null -----------

test('T-203: /find без аргумента и без совпадений отвечает текстом, без пустого reply_markup', async () => {
  await handleCommand('/tag', 'проект', CHAT, 10, 'owner', '42');
  for (const arg of ['', 'нет-такого-слова']) {
    calls.length = 0;
    await handleCommand('/find', arg, CHAT, 10, 'owner', '42');
    const sent = calls.find((c) => c.method === 'sendMessage');
    assert.ok(sent, `/find «${arg}»: ответ не отправлен`);
    assert.match(sent.body.text, arg ? /Ничего не нашлось/ : /🔎 Поиск/);
    // null в reply_markup Telegram отклоняет целиком («object expected»), и команда молчит.
    assert.equal(sent.body.reply_markup, undefined, `/find «${arg}»: reply_markup не должен быть null`);
  }
});

test('T-205: /find #тег и /tags <тег> не теряют клавиатуру', async () => {
  await handleCommand('/tag', 'проект', CHAT, 10, 'owner', '42');
  calls.length = 0;
  await handleCommand('/find', '#проект', CHAT, 10, 'owner', '42');
  const sent = calls.find((c) => c.method === 'sendMessage');
  assert.ok(sent && sent.body.reply_markup && Array.isArray(sent.body.reply_markup.inline_keyboard), 'клавиатура тега');
});
