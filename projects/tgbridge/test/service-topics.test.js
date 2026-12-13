/**
 * @file test/service-topics.test.js
 * @role Служебные темы: живая, удалённая (восстанавливаем и запоминаем id),
 *   недоступная (попадает в missing), алиас с конфига перезаписывает override.
 * @uses src/features/service-topics
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkServiceTopics, serviceTopicItems } = require('../src/features/service-topics');

const SAME = { ok: false, description: 'Bad Request: TOPIC_NOT_MODIFIED' };
const GONE = { ok: false, description: 'Bad Request: TOPIC_ID_INVALID' };

function fakeTg(responses) {
  const calls = [];
  let i = 0;
  const tg = async (method, body) => {
    calls.push({ method, body });
    if (method === 'createForumTopic') return { ok: true, result: { message_thread_id: 999 } };
    if (method === 'reopenForumTopic') return { ok: true, result: true };
    if (method === 'sendMessage') return { ok: true, result: { message_id: 1234 } };
    if (method === 'pinChatMessage') return { ok: true, result: true };
    return responses[i++] || SAME;
  };
  return { tg, calls };
}

test('живая тема: TOPIC_NOT_MODIFIED считается «жива», ничего не создаём', async () => {
  const state = { alertsThread: 511 };
  const { tg, calls } = fakeTg([SAME]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(r.checked, 1);
  assert.equal(r.alive, 1);
  assert.equal(calls.filter((c) => c.method === 'createForumTopic').length, 0);
});

test('удалённая тема алертов: создаём заново и запоминаем новый id', async () => {
  const state = { alertsThread: 511 };
  let saved = 0;
  const { tg, calls } = fakeTg([GONE]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => { saved += 1; } });
  assert.deepEqual(r.restored.map((x) => x.key), ['alerts']);
  assert.equal(state.alertsThread, 999);
  assert.equal(saved > 0, true);
  const create = calls.find((c) => c.method === 'createForumTopic');
  assert.match(create.body.name, /Алерт · мониторинг/);
});

test('тема бэкапа: id пишется в state.backupTopic вместе с чатом', async () => {
  const state = { backupTopic: '-100:224' };
  const { tg } = fakeTg([GONE]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(state.backupTopic, '-100:999');
});

test('алиас из конфига: не переименовываем (ключа нет в имени темы)', async () => {
  const state = {};
  const aliases = new Map([['inbox', { chatId: '-100', threadId: 7877 }]]);
  const { tg, calls } = fakeTg([]);
  const items = serviceTopicItems({ state, aliases });
  assert.equal(items[0].renameTo, null, 'имя адресата бот не задаёт');
  await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(calls.filter((c) => c.method === 'editForumTopic').length, 0, 'editForumTopic по адресату запрещён');
  assert.equal(calls.filter((c) => c.method === 'reopenForumTopic').length > 0, true);
});

test('удалённый адресат из конфига: не создаём дубль, а просим поправить конфиг', async () => {
  const state = {};
  const aliases = new Map([['inbox', { chatId: '-100', threadId: 7877 }]]);
  // Адресат проверяется через reopenForumTopic — значит мёртвым должен быть он.
  const calls = [];
  const tg = async (method) => { calls.push({ method }); return GONE; };
  const items = serviceTopicItems({ state, aliases });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(calls.filter((c) => c.method === 'createForumTopic').length, 0, 'дубль темы не создаём');
  assert.equal(r.missing.length, 1);
  assert.match(r.missing[0].reason, /TOPIC_ALIASES/);
  assert.equal(state.serviceTopicOverrides, undefined);
});

test('недоступная тема (не удалена, но и не отвечает) — в missing, без создания', async () => {
  const state = { alertsThread: 511 };
  const { tg, calls } = fakeTg([{ ok: false, description: 'Bad Request: chat not found' }]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(r.missing.length, 1);
  assert.equal(calls.filter((c) => c.method === 'createForumTopic').length, 0);
});

test('429 от Telegram: проверка останавливается, причина видна', async () => {
  const state = { alertsThread: 511, backupTopic: '-100:224' };
  const items = serviceTopicItems({ state, aliases: new Map() });
  const calls = [];
  const tg = async (method, body) => { calls.push(method); return { ok: false, error_code: 429, description: 'Too Many Requests: retry after 30' }; };
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(r.rateLimited, true);
  assert.equal(calls.length, 1, 'после 429 остальные темы не трогаем');
  assert.match(r.missing[0].reason, /429/);
});

test('живая, но закрытая тема: бот просит открыть её (алерты не теряются)', async () => {
  const state = { alertsThread: 511 };
  const { tg, calls } = fakeTg([SAME]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(r.alive, 1);
  const reopen = calls.find((c) => c.method === 'reopenForumTopic');
  assert.ok(reopen, 'должен позвать reopenForumTopic');
  assert.equal(reopen.body.message_thread_id, 511);
  assert.deepEqual(r.missing, []);
});

test('reopen не удался: тема попадает в missing с причиной', async () => {
  const state = { alertsThread: 511 };
  const responses = [SAME];
  const tg = async (method, body) => {
    if (method === 'editForumTopic') return SAME;
    if (method === 'reopenForumTopic') return { ok: false, description: 'Bad Request: not enough rights' };
    return { ok: true, result: {} };
  };
  const items = serviceTopicItems({ state, aliases: new Map() });
  const r = await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  assert.equal(r.missing.length, 1);
  assert.match(r.missing[0].reason, /not enough rights/);
});

test('восстановленная тема получает карточку и закреп', async () => {
  const state = { alertsThread: 511 };
  const { tg, calls } = fakeTg([GONE]);
  const items = serviceTopicItems({ state, aliases: new Map() });
  await checkServiceTopics({ chatId: '-100', items, tg, state, save: () => {} });
  const sent = calls.find((c) => c.method === 'sendMessage');
  const pinned = calls.find((c) => c.method === 'pinChatMessage');
  assert.ok(sent, 'карточка должна уйти в новую тему');
  assert.equal(sent.body.message_thread_id, 999);
  assert.match(sent.body.text, /Алерт · мониторинг/);
  assert.ok(pinned, 'карточка должна быть закреплена');
  assert.equal(pinned.body.message_id, 1234);
});
