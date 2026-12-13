/**
 * @file test/tags-api.test.js
 * @role HTTP API тегов: токен (401), CORS, rate limit (429), чтение реестра/индекса/
 *       аудита/health и запись тегов (T-201); таймлайн журнала без сети.
 * @uses src/features/tags-api, src/features/tags, src/features/tag-index, src/features/tag-audit
 * @invariants Порта нет: запрос и ответ — EventEmitter'ы, как в notifications.test.js.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-tags-api-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890,42';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.BRIDGE_STATE_FILE = path.join(DIR, 'state.json');
process.env.TAGS_API_TOKEN = 'test-tags-token';
process.env.TAGS_CORS_ORIGINS = 'https://agents.offlinenet.io,https://core.offlinenet.io';

const test = require('node:test');
const assert = require('node:assert/strict');
const tagsApiModule = require('../src/features/tags-api');
const tags = require('../src/features/tags');
const index = require('../src/features/tag-index');
const audit = require('../src/features/tag-audit');
const { state } = require('../src/store');
const bindingModel = require('../src/features/bindings');

const CHAT = -1001234567890;
const TOKEN = 'test-tags-token';
// ALLOWED в config собирается из /run/secrets/bridge.env (env ALLOWED_CHATS он не читает),
// поэтому в тесте чат добавляем руками — как это делает polygon.test.js.
require('../src/config').ALLOWED.push(String(CHAT), '42');

const JOURNAL = {
  'session-5': [
    { type: 'user/message', seq: 1, time: 1000, data: { message: { content: [{ type: 'text', text: 'сделай #сверку' }] } } },
    { type: 'tool/call', seq: 2, time: 2000, data: { name: 'bash' } },
    { type: 'approval/asked', seq: 3, time: 3000, data: { toolName: 'bash', reason: 'запись файла' } },
    { type: 'assistant/message', seq: 4, time: 4000, data: { message: { content: [{ type: 'text', text: 'готово' }] } } },
    { type: 'reasoning/hidden', seq: 5, time: 5000, data: { text: 'секретные мысли' } },
  ],
};

function clean() {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, { offset: 0, threads: {}, bindings: {}, tagRegistry: {}, tagAccess: {} });
  bindingModel.migrate();
  index.reset();
  audit.reset();
  fs.rmSync(index.filePath(), { force: true });
  fs.rmSync(audit.filePath(), { force: true });
}

function bind(threadId, extra = {}) {
  const res = bindingModel.bind({
    chatId: CHAT, threadId, sessionId: `session-${threadId}`,
    title: `Тема ${threadId}`, area: '/workspace', ...extra,
  });
  if (extra.status) bindingModel.setStatus(`${CHAT}:${threadId}`, extra.status);
  return res;
}

function makeApi() {
  return tagsApiModule.createTagsApi({
    readJournal: async (sessionId) => JOURNAL[sessionId] || [],
    log: { error() {}, log() {} },
  });
}

function fakeRequest({ method = 'GET', url = '/tags', headers = {}, ip = '127.0.0.1', body } = {}) {
  const emitter = new EventEmitter();
  emitter.method = method;
  emitter.url = url;
  emitter.headers = headers;
  emitter.socket = { remoteAddress: ip };
  setImmediate(() => {
    if (body !== undefined) emitter.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
    emitter.emit('end');
  });
  return emitter;
}

function fakeResponse() {
  const emitter = new EventEmitter();
  const out = { status: 0, body: '', headers: {}, writableEnded: false };
  emitter.writeHead = (status, headers) => { out.status = status; out.headers = headers || {}; };
  emitter.end = (body) => { out.body = body || ''; out.writableEnded = true; emitDone(); };
  out.emitter = emitter;
  const waiters = [];
  function emitDone() { for (const fn of waiters) fn(); }
  out.done = () => (out.writableEnded ? Promise.resolve() : new Promise((r) => waiters.push(r)));
  out.json = () => JSON.parse(out.body);
  return out;
}

async function call(api, options) {
  const res = fakeResponse();
  await api.handle(fakeRequest(options), res.emitter);
  await res.done();
  return res;
}

function auth(extra = {}) {
  return { authorization: 'Bearer ' + TOKEN, ...extra };
}

test.beforeEach(() => clean());

test('тело больше лимита — 400 bad-json, общий разбор не копит байты', async () => {
  const api = makeApi();
  bind(11);
  const big = 'x'.repeat(70 * 1024); // лимит 64 КБ
  const res = await call(api, {
    method: 'POST', url: '/tags', headers: auth({ origin: 'https://agents.offlinenet.io' }), body: big,
  });
  assert.equal(res.status, 400);
  assert.equal(res.json().error, 'bad-json');
  assert.match(res.json().message, /больше 65536/);
});

test('tokenOk и originsAllowed: строгий Bearer и только свои Origin', () => {
  assert.equal(tagsApiModule.tokenOk('Bearer abc', 'abc'), true);
  assert.equal(tagsApiModule.tokenOk('bearer abc', 'abc'), true);
  assert.equal(tagsApiModule.tokenOk('Bearer abd', 'abc'), false);
  assert.equal(tagsApiModule.tokenOk('', 'abc'), false);
  assert.equal(tagsApiModule.tokenOk('Bearer abc', ''), false);
  assert.equal(tagsApiModule.originsAllowed('https://agents.offlinenet.io', ['https://agents.offlinenet.io']), true);
  assert.equal(tagsApiModule.originsAllowed('https://evil.test', ['https://agents.offlinenet.io']), false);
  assert.equal(tagsApiModule.originsAllowed('http://localhost:5173', ['https://agents.offlinenet.io']), true);
});

test('без токена — 401, с токеном — данные (T-201)', async () => {
  bind(5);
  const api = makeApi();
  const noToken = await call(api, { url: '/tags' });
  assert.equal(noToken.status, 401);
  assert.equal(noToken.json().ok, false);

  const wrong = await call(api, { url: '/tags', headers: { authorization: 'Bearer nope' } });
  assert.equal(wrong.status, 401);

  const ok = await call(api, { url: '/tags', headers: auth() });
  assert.equal(ok.status, 200);
  assert.equal(ok.json().ok, true);
});

test('GET /tags: реестр с counts и авто-сводкой', async () => {
  bind(0);
  bind(5);
  tags.addTags(CHAT, 0, ['проект']);
  tags.addTags(CHAT, 5, ['проект', 'todo']);
  index.record({ chatId: CHAT, threadId: 5, messageId: 10, ts: 500, text: '#todo', source: 'web' });

  const res = await call(makeApi(), { url: '/tags', headers: auth() });
  const body = res.json();
  assert.deepEqual(body.tags.map((t) => [t.tag, t.count]), [['проект', 2], ['todo', 1]]);
  assert.deepEqual(body.auto.status, { 'актив': 2, 'архив': 0 });
  assert.equal(body.auto.areas.workspace, 2);
  assert.equal(body.totals.topics, 2);
  assert.equal(body.totals.manual, 3);
});

test('CORS: свой Origin — заголовок, чужой — нет; OPTIONS — 204', async () => {
  bind(5);
  const api = makeApi();
  const allowed = await call(api, {
    url: '/tags', headers: auth({ origin: 'https://agents.offlinenet.io' }),
  });
  assert.equal(allowed.headers['Access-Control-Allow-Origin'], 'https://agents.offlinenet.io');

  const evil = await call(api, { url: '/tags', headers: auth({ origin: 'https://evil.test' }) });
  assert.equal(evil.headers['Access-Control-Allow-Origin'], undefined);

  const preflight = await call(api, {
    method: 'OPTIONS', url: '/tags', headers: { origin: 'https://core.offlinenet.io' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
});

test('rate limit: 30 запросов в минуту, 31-й — 429', async () => {
  bind(5);
  const api = makeApi();
  let last;
  for (let i = 0; i < 30; i += 1) {
    last = await call(api, { url: '/tags/health', headers: auth(), ip: '10.0.0.9' });
    assert.equal(last.status, 200, `запрос ${i + 1}`);
  }
  const blocked = await call(api, { url: '/tags/health', headers: auth(), ip: '10.0.0.9' });
  assert.equal(blocked.status, 429);
  const otherIp = await call(api, { url: '/tags/health', headers: auth(), ip: '10.0.0.10' });
  assert.equal(otherIp.status, 200, 'лимит считается на IP');
});

test('rate limit: за прокси IP берётся из X-Forwarded-For', async () => {
  bind(5);
  const api = makeApi();
  const headers = auth({ 'x-forwarded-for': '203.0.113.5, 10.0.0.2' });
  for (let i = 0; i < 30; i += 1) {
    const res = await call(api, { url: '/tags/health', headers, ip: '127.0.0.1' });
    assert.equal(res.status, 200);
  }
  const blocked = await call(api, { url: '/tags/health', headers, ip: '127.0.0.1' });
  assert.equal(blocked.status, 429);
  const other = await call(api, { url: '/tags/health', headers: auth({ 'x-forwarded-for': '203.0.113.6' }), ip: '127.0.0.1' });
  assert.equal(other.status, 200, 'другой клиент не попадает под чужой лимит');
});

test('GET /tags/events не отдаёт события чужих чатов', async () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект'], { by: '42' });
  bindingModel.bind({ chatId: -100999, threadId: 1, sessionId: 'session-x', title: 'Чужой', area: '/workspace' });
  tags.addTags(-100999, 1, ['секрет'], { by: '77' });
  const body = (await call(makeApi(), { url: '/tags/events', headers: auth() })).json();
  assert.deepEqual(body.events.map((e) => e.chatId), [CHAT], 'событие чужого чата скрыто');
});

test('GET /tags/index: темы по тегу и сообщения со ссылкой', async () => {
  bind(0, { title: 'General' });
  bind(5, { title: 'Сверка' });
  tags.addTags(CHAT, 5, ['проект']);
  index.record({ chatId: CHAT, threadId: 5, messageId: 77, ts: 900, text: 'надо #проект', source: 'tg' });

  const res = await call(makeApi(), { url: '/tags/index?tag=проект', headers: auth() });
  const body = res.json();
  assert.equal(body.total, 1);
  assert.equal(body.topics[0].threadId, 5);
  assert.deepEqual(body.topics[0].tags, ['проект']);
  assert.ok(body.topics[0].auto.some((t) => t.tag === 'workspace'));
  assert.equal(body.messages.total, 1);
  assert.match(body.messages.items[0].url, /^https:\/\/t\.me\/c\/1234567890\/5\/77$/);
  assert.equal(body.messages.items[0].snippet, 'надо #проект');
});

test('GET /tags/index: фильтры area и status', async () => {
  bind(5, { area: '/workspace/projects/crypto' });
  bind(6, { area: '/workspace', status: 'stale' });
  const api = makeApi();
  const crypto = (await call(api, { url: '/tags/index?area=crypto', headers: auth() })).json();
  assert.equal(crypto.total, 1);
  assert.equal(crypto.topics[0].threadId, 5);
  const archive = (await call(api, { url: '/tags/index?status=archive', headers: auth() })).json();
  assert.equal(archive.total, 1);
  assert.equal(archive.topics[0].threadId, 6);
});

test('GET /tags/index?sessionId: авто-теги событий и таймлайн без скрытых блоков', async () => {
  bind(5);
  const res = await call(makeApi(), { url: '/tags/index?sessionId=session-5&tag=approval', headers: auth() });
  const body = res.json();
  assert.equal(body.total, 1);
  const autoTags = body.topics[0].auto.map((t) => t.tag);
  assert.ok(autoTags.includes('tool'));
  assert.ok(autoTags.includes('approval'));
  assert.deepEqual(body.timeline.map((t) => t.type), ['user/message', 'tool/call', 'approval/asked', 'assistant/message']);
  assert.match(body.timeline[0].snippet, /#сверку/);
  assert.ok(!JSON.stringify(body).includes('секретные мысли'), 'скрытые reasoning-блоки не отдаём');
});

test('GET /tags/events: аудит с фильтрами, не больше 200', async () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект'], { by: '42' });
  tags.removeTag(CHAT, 5, 'проект', { by: '43', source: 'api' });
  const res = await call(makeApi(), { url: '/tags/events?tag=проект', headers: auth() });
  const body = res.json();
  assert.equal(body.events.length, 2);
  assert.equal(body.events[0].action, 'remove', 'новые сверху');
  assert.equal(body.events[0].source, 'api');
  const limited = (await call(makeApi(), { url: '/tags/events?limit=1', headers: auth() })).json();
  assert.equal(limited.events.length, 1);
});

test('GET /tags/health: версия, размеры и cap, без путей и токена', async () => {
  bind(5);
  index.record({ chatId: CHAT, threadId: 5, messageId: 1, ts: 1, text: '#a' });
  const res = await call(makeApi(), { url: '/tags/health', headers: auth() });
  const body = res.json();
  assert.equal(body.ok, true);
  assert.match(body.version, /^\d+\.\d+\.\d+$/);
  assert.equal(body.index.cap, 2000);
  assert.equal(body.events.cap, 5000);
  assert.equal(body.api.rateLimit, 30);
  const text = res.body;
  assert.ok(!text.includes(TOKEN), 'токен не отдаём');
  assert.ok(!text.includes('/data') && !text.includes('/workspace'), 'пути вне /workspace не отдаём');
});

test('POST /tags: add и remove под токеном владельца', async () => {
  bind(5);
  const api = makeApi();
  const added = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: '#Проект', chatId: CHAT, threadId: 5 },
  });
  assert.equal(added.status, 200);
  assert.deepEqual(added.json().tags, ['проект']);
  assert.deepEqual(bindingModel.get(CHAT, 5).tags, ['проект']);

  const removed = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'remove', tag: 'проект', chatId: CHAT, threadId: 5 },
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.json().removed, true);
  assert.deepEqual(bindingModel.get(CHAT, 5).tags, []);
});

test('POST /tags: ошибки — авто-тег 400, чужая тема 404, viewer без права 403', async () => {
  bind(5);
  const api = makeApi();
  const reserved = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: 'актив', chatId: CHAT, threadId: 5 },
  });
  assert.equal(reserved.status, 400);
  assert.match(reserved.json().error, /авто-тег/);

  const missing = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: 'проект', chatId: CHAT, threadId: 999 },
  });
  assert.equal(missing.status, 404);

  const viewer = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: 'проект', chatId: CHAT, threadId: 5, by: '43' },
  });
  assert.equal(viewer.status, 403);

  tags.grant(CHAT, 5, '43', { by: '42' });
  const granted = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: 'проект', chatId: CHAT, threadId: 5, by: '43' },
  });
  assert.equal(granted.status, 200);
});

test('POST /tags: кривое тело и действие — 400', async () => {
  bind(5);
  const api = makeApi();
  const badAction = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'delete', tag: 'x', chatId: CHAT, threadId: 5 },
  });
  assert.equal(badAction.status, 400);

  const badTarget = await call(api, {
    method: 'POST', url: '/tags', headers: auth(),
    body: { action: 'add', tag: 'x' },
  });
  assert.equal(badTarget.status, 400);

  const badJson = await call(api, {
    method: 'POST', url: '/tags', headers: auth(), body: '{not json',
  });
  assert.equal(badJson.status, 400);
});

test('чужие чаты не отдаются: тема вне ALLOWED_CHATS не попадает в /tags', async () => {
  bindingModel.bind({ chatId: -100999, threadId: 1, sessionId: 'session-x', title: 'Чужой', area: '/workspace' });
  tags.addTags(-100999, 1, ['секрет']);
  bind(5);
  const body = (await call(makeApi(), { url: '/tags', headers: auth() })).json();
  assert.equal(body.totals.topics, 1);
  assert.equal(body.tags.find((t) => t.tag === 'секрет'), undefined);
});

// --- T-210: экспорт для портала (read-only, без Bearer) ----------------------

test('T-210: GET /tags/export без токена отдаёт снимок, но не меняет состояние', async () => {
  bind(5, { title: 'Сверка контракта' });
  tags.addTags(CHAT, 5, ['проект']);
  index.record({ chatId: CHAT, threadId: 5, messageId: 100, text: 'задача #проект', sessionId: 'session-5', source: 'tg' });
  const before = JSON.stringify(state);

  // Без Authorization — сознательно: страница портала ходит через свой nginx.
  const res = await call(makeApi(), { url: '/tags/export' });
  assert.equal(res.status, 200);
  assert.match(String(res.headers['Cache-Control'] || ''), /no-store/);
  const body = res.json();
  assert.equal(body.ok, true);
  assert.ok(body.updatedAt > 0, 'updatedAt — для «обновлено N сек назад»');
  assert.equal(body.totals.topics, 1);
  assert.equal(body.totals.manual, 1);
  assert.equal(body.tags[0].tag, 'проект');
  assert.equal(body.topics[0].title, 'Сверка контракта');
  assert.deepEqual(body.topics[0].tags, ['проект']);
  // Последний источник — сообщение в индексе, поэтому авто-тег #tg тоже здесь.
  assert.deepEqual(body.topics[0].auto, ['workspace', 'актив', 'tg']);
  assert.match(body.topics[0].topicUrl, /^https:\/\/t\.me\/c\//);
  assert.match(body.topics[0].sessionUrl, /session=session-5/);
  assert.equal(body.messages.length, 1);
  assert.match(body.messages[0].url, /\/5\/100$/);
  assert.equal(body.messages[0].topicTitle, 'Сверка контракта');
  assert.ok(Array.isArray(body.events));
  assert.equal(body.caps.index, 2000);
  assert.equal(body.caps.events, 5000);

  const text = JSON.stringify(body);
  assert.doesNotMatch(text, /tags-token|Bearer|TAGS_API_TOKEN/, 'секретов в экспорте нет');
  assert.doesNotMatch(text, /\/(root|data|opt)\//, 'файловых путей хоста в экспорте нет');
  assert.equal(JSON.stringify(state), before, 'экспорт только читает');
});

test('T-210: экспорт не отдаёт чужие чаты и поддерживает только GET', async () => {
  bindingModel.bind({ chatId: -100999, threadId: 1, sessionId: 'session-x', title: 'Чужой', area: '/workspace' });
  tags.addTags(-100999, 1, ['секрет']);
  // Индекс общий: сообщение из чужого чата не должно попасть в экспорт.
  index.record({ chatId: -100999, threadId: 1, messageId: 1, text: 'чужое #секрет', ts: Date.now(), source: 'tg' });
  bind(5);
  const body = (await call(makeApi(), { url: '/tags/export' })).json();
  assert.equal(body.totals.topics, 1);
  assert.equal(body.tags.find((t) => t.tag === 'секрет'), undefined);
  assert.equal(body.messages.length, 0, 'сообщения чужих чатов не отдаются');

  const post = await call(makeApi(), { method: 'POST', url: '/tags/export', body: {} });
  assert.equal(post.status, 405);
  assert.equal(String(post.headers.allow || ''), 'GET');

  // Остальные маршруты по-прежнему требуют токен.
  const guarded = await call(makeApi(), { url: '/tags' });
  assert.equal(guarded.status, 401);
});

test('T-210: экспорт на пустом магазине — валидный JSON без падения', async () => {
  const res = await call(makeApi(), { url: '/tags/export' });
  assert.equal(res.status, 200);
  const body = res.json();
  assert.deepEqual(body.topics, []);
  assert.deepEqual(body.messages, []);
  assert.equal(body.totals.topics, 0);
  assert.ok(body.updatedAt > 0);
});
