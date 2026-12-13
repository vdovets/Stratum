/**
 * @file test/topic-guard.test.js
 * @role Служебные темы и переименование: тема-адресат защищена, автоимя
 *       выключено по умолчанию, занятое имя получает «· 2».
 * @uses src/lib/topics
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { freeName, isProtectedRecord, aliasThreads } = require('../src/lib/topics');

const aliases = { inbox: { chatId: '-100', threadId: 7877 } };

test('тема-адресат защищена даже с чужим именем', () => {
  const rec = { key: '-100:7877', chatId: -100, threadId: 7877, topicName: 'workspace · Greeting' };
  assert.equal(isProtectedRecord(rec, aliases), true);
});

test('обычная тема не защищена', () => {
  const rec = { key: '-100:50', chatId: -100, threadId: 50, topicName: 'workspace · Greeting' };
  assert.equal(isProtectedRecord(rec, aliases), false);
});

test('служебное имя «Входящие» защищено и без алиаса', () => {
  assert.equal(isProtectedRecord({ chatId: -100, threadId: 9, topicName: 'Входящие' }), true);
});

test('занятое имя получает «· 2»', () => {
  const records = [
    { key: '-100:1', chatId: -100, topicName: 'workspace · Greeting' },
    { key: '-100:2', chatId: -100, topicName: 'workspace · Greeting · 2' },
  ];
  assert.equal(freeName(records, -100, 'workspace · Greeting', '-100:3'), 'workspace · Greeting · 3');
});

test('свободное имя не меняется', () => {
  const records = [{ key: '-100:1', chatId: -100, topicName: 'Другая тема' }];
  assert.equal(freeName(records, -100, 'workspace · Greeting', '-100:3'), 'workspace · Greeting');
});

test('своё имя не считается занятым', () => {
  const records = [{ key: '-100:3', chatId: -100, topicName: 'workspace · Greeting' }];
  assert.equal(freeName(records, -100, 'workspace · Greeting', '-100:3'), 'workspace · Greeting');
});

test('алиасы другого чата не мешают', () => {
  assert.equal(aliasThreads(-200, aliases).size, 0);
});

test('имена со префиксом «Алерт · » — служебные (соглашение 13.12)', () => {
  const { isProtectedTopicName } = require('../src/lib/topics');
  assert.equal(isProtectedTopicName('Алерт · мониторинг'), true);
  assert.equal(isProtectedTopicName('Алерт · бэкап'), true);
  assert.equal(isProtectedTopicName('Алерт · мониторинг канала'), false);
  assert.equal(isProtectedTopicName('Алерты'), true);
});
