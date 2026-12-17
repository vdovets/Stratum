/**
 * @file test/inline.test.js
 * @role Инлайн-режим `@bot` (задание 5): результаты по темам и сессиям, ссылки,
 *       только для своих, инлайн выключен флагом (T-225, T-226).
 * @uses src/features/inline
 * @invariants Сети нет: answerInlineQuery подменён заглушкой; чужие чаты и люди
 *             не получают данных.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.TELEGRAM_INLINE = '1';
process.env.MINIAPP_URL = 'https://agents.offlinenet.io/';

const inline = require('../src/features/inline');

const CHAT = -1001234567890;
const records = [
  { chatId: CHAT, threadId: 5, title: 'Смета crypto', status: 'active', area: '/workspace/projects/crypto', groupLabel: 'crypto' },
  { chatId: CHAT, threadId: 6, title: 'Портал', status: 'active', area: '/workspace', groupLabel: 'основная' },
  { chatId: 42, threadId: 7, title: 'Личная тема', status: 'active', area: '/workspace' },
];
const sessions = [
  { id: 'session-abc', title: 'Смета без темы' },
  { id: 'session-def', title: 'Другое' },
];

test('T-225: инлайн находит темы и даёт ссылки t.me', () => {
  const results = inline.inlineResults(records, sessions, 'смет');
  const topics = results.filter((r) => r.id.startsWith('topic:'));
  assert.equal(topics.length, 1);
  assert.match(topics[0].url, /^https:\/\/t\.me\/c\//);
  assert.match(topics[0].description, /crypto/);
  // Публичная/личная тема без числовой ссылки в результаты не попадает.
  assert.ok(!results.some((r) => r.id === 'topic:42:7'));
});

test('T-218: viewer в инлайне видит только темы своих чатов (P3)', async () => {
  const CHAT2 = -1009999999999;
  const two = [
    { chatId: CHAT, threadId: 5, title: 'Смета crypto', status: 'active', area: '/workspace/projects/crypto', groupLabel: 'crypto' },
    { chatId: CHAT2, threadId: 8, title: 'Смета чужая', status: 'active', area: '/workspace', groupLabel: 'чужая' },
  ];
  const sent = [];
  const tg = async (method, payload) => { sent.push({ method, payload }); return { ok: true, result: true }; };
  await inline.handleInlineQuery({ id: 'q1', from: { id: 43 }, query: 'Смета' },
    { enabled: true, tg, records: two, sessions: [], memberOf: async (chatId) => chatId === CHAT });
  const results = sent[0].payload.results;
  assert.ok(results.some((r) => r.id === 'topic:' + CHAT + ':5'), 'свой чат виден');
  assert.ok(!results.some((r) => r.id === 'topic:' + CHAT2 + ':8'), 'чужой чат скрыт');
  // Owner ограничением не страдает: memberOf не зовётся.
  sent.length = 0;
  await inline.handleInlineQuery({ id: 'q2', from: { id: 42 }, query: 'Смета' },
    { enabled: true, tg, records: two, sessions: [], memberOf: async () => false });
  assert.equal(sent[0].payload.results.filter((r) => r.id.startsWith('topic:')).length, 2);
});

test('T-225: сессия без темы — ссылка на веб с ?session=', () => {
  const results = inline.inlineResults(records, sessions, 'смет');
  const session = results.find((r) => r.id === 'session:session-abc');
  assert.ok(session);
  assert.match(session.url, /\?session=session-abc$/);
});

test('T-225: привязанная сессия не предлагается как «без темы»', () => {
  const boundRecords = [{ chatId: CHAT, threadId: 5, title: 'Смета', status: 'active', sessionId: 'session-abc' }];
  const results = inline.inlineResults(boundRecords, sessions, 'смет');
  assert.ok(!results.some((r) => r.id === 'session:session-abc'));
});

test('T-225: пустой запрос — пусто, до 10 результатов', () => {
  assert.deepEqual(inline.inlineResults(records, sessions, ''), []);
  const many = Array.from({ length: 30 }, (_, i) => ({
    chatId: CHAT, threadId: 100 + i, title: `Тема ${i}`, status: 'active', area: '/workspace',
  }));
  assert.ok(inline.inlineResults(many, [], 'тема').length <= inline.MAX_RESULTS);
});

test('T-225: режим tag:<тег> ищет темы по ручному тегу', () => {
  const tagged = [
    { chatId: CHAT, threadId: 5, title: 'Смета', status: 'active', area: '/workspace/projects/crypto', tags: ['бюджет'] },
    { chatId: CHAT, threadId: 6, title: 'Бюджет портала', status: 'active', area: '/workspace', tags: ['портал'] },
  ];
  const results = inline.inlineResults(tagged, sessions, 'tag:бюджет');
  assert.equal(results.length, 1);
  assert.match(results[0].title, /Смета/);
  assert.deepEqual(inline.inlineResults(tagged, sessions, 'tag:'), [], 'пустой тег — пусто');
});

test('T-225: чужой человек не получает данные', async () => {
  const sent = [];
  const tg = async (method, payload) => { sent.push({ method, payload }); return { ok: true, result: true }; };
  await inline.handleInlineQuery({ id: 'q1', from: { id: 999 }, query: 'смета' }, { tg });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].payload.results, [], 'пустой список для человека не из списка доступа');
  assert.equal(sent[0].payload.is_personal, true);
});

test('T-225: свой человек получает результаты, ответ один', async () => {
  const sent = [];
  const tg = async (method, payload) => { sent.push({ method, payload }); return { ok: true, result: true }; };
  // Записи и сессии передаём явно: тест не должен зависеть от state.json и хоста.
  await inline.handleInlineQuery({ id: 'q2', from: { id: 42 }, query: 'Портал' }, { tg, records, sessions });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].method, 'answerInlineQuery');
  assert.ok(sent[0].payload.results.length >= 1);
  for (const r of sent[0].payload.results) {
    assert.equal(r.type, 'article');
    assert.ok(r.input_message_content && r.input_message_content.message_text);
  }
});

test('T-226: инлайн выключен флагом — подсказка /find, без падения', async () => {
  const sent = [];
  const tg = async (method, payload) => { sent.push({ method, payload }); return { ok: true, result: true }; };
  const res = await inline.handleInlineQuery({ id: 'q3', from: { id: 42 }, query: 'смет' }, { tg, enabled: false });
  assert.deepEqual(res, { ok: false, skipped: true }, 'выключенный инлайн молчит и не падает');
  assert.equal(sent.length, 0, 'никакого answerInlineQuery');
  assert.equal(inline.allowInlineUser(42), true);
  assert.equal(inline.allowInlineUser(0), false);
  assert.equal(inline.allowInlineUser(''), false);
});
