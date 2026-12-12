/**
 * @file test/topics.test.js
 * @role Тесты защиты служебных тем от переименования, привязки и закрытия по архиву.
 * @uses src/lib/topics
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isProtectedTopicName, isProtectedRecord, isProtectedThread, registerServiceThread, isServiceTopic } = require('../src/lib/topics');

test('служебные темы защищены по точному имени', () => {
  assert.equal(isProtectedTopicName('Алерты'), true);
  assert.equal(isProtectedTopicName('Кросс-тест отчёт'), true);
  assert.equal(isProtectedTopicName('workspace · Кросс-тест отчёт'), true, 'метка области не спасает');
  assert.equal(isProtectedTopicName('кросс-тест'), true);
});

test('тема сессии со словом «кросс» в названии — обычная, не служебная', () => {
  // Реальные случаи 06.12: из-за вхождения подстроки бот не создавал тему для сессии
  // «Кросс-тест ресурсов портала и ИИ-поиск» и не закрывал архивную
  // «workspace · Продолжение кросс-теста Stratum».
  assert.equal(isProtectedTopicName('workspace · Кросс-тест ресурсов портала и ИИ-поиск'), false);
  assert.equal(isProtectedTopicName('workspace · Продолжение кросс-теста Stratum'), false);
  assert.equal(isProtectedTopicName('workspace · Кросс-чеклист сервисов и объектов'), false);
});

test('обычные темы не защищены', () => {
  assert.equal(isProtectedTopicName('workspace · btc'), false);
  assert.equal(isProtectedTopicName(''), false);
  assert.equal(isProtectedTopicName('Алерты и метрики'), false, 'служебная — ровно «Алерты»');
});

test('запись с защищённым topicName не трогается', () => {
  assert.equal(isProtectedRecord({ topicName: 'workspace · Алерты' }), true);
  assert.equal(isProtectedRecord({ topicName: 'workspace · deploy' }), false);
  assert.equal(isProtectedRecord({ topicName: 'workspace · Кросс-тест ресурсов' }), false);
  assert.equal(isProtectedRecord(null), false);
});

test('служебная тема «Входящие» защищена по имени — с меткой области и без', () => {
  // 12.12: «Hi» в эту тему завёл сессию и переименовал её. Имя служебное — ровно «Входящие».
  assert.equal(isProtectedTopicName('Входящие'), true);
  assert.equal(isProtectedTopicName('входящие'), true);
  assert.equal(isProtectedTopicName('workspace · Входящие'), true, 'метка области не спасает');
  assert.equal(isProtectedTopicName('Входящие события'), false, 'по вхождению не защищаем');
  assert.equal(isProtectedRecord({ chatId: -100, threadId: 9, topicName: 'workspace · Входящие' }), true);
});

test('поток-адресат защищён по id, даже когда привязки и имени ещё нет', () => {
  const aliases = { inbox: { chatId: '-100', threadId: 7877 } };
  assert.equal(isProtectedThread(-100, 7877, aliases), true);
  assert.equal(isProtectedThread('-100', 7877, aliases), true);
  assert.equal(isProtectedThread(-100, 50, aliases), false, 'соседняя тема обычная');
  assert.equal(isProtectedThread(-200, 7877, aliases), false, 'другой чат');
  assert.equal(isProtectedThread(-100, 0, aliases), false, 'General не служебная');
  assert.equal(isProtectedRecord({ chatId: -100, threadId: 7877, topicName: 'old name' }, aliases), true);
});

test('алиасы из конфига приходят как Map и всё равно защищают', () => {
  // Конфиг отдаёт Map; Object.values(Map) пуст — до 12.12 защита по алиасу молча не работала.
  const map = new Map([['inbox', { chatId: '-100', threadId: 7877 }]]);
  assert.equal(isProtectedThread(-100, 7877, map), true);
  assert.equal(isProtectedThread(-100, 50, map), false);
  assert.equal(isProtectedRecord({ chatId: -100, threadId: 7877, topicName: 'чужое' }, map), true);
});

test('тема «Алерты», созданная ботом, защищена по id из состояния', () => {
  // Долг P2 12.12: имя человек может сменить, а id темы бот создаёт сам и помнит.
  const aliases = new Map();
  assert.equal(registerServiceThread(aliases, 'alerts', '-100', 511), true);
  assert.equal(isServiceTopic(null, -100, 511, aliases), true, 'по потоку, даже с чужим именем');
  assert.equal(isServiceTopic(null, -100, 512, aliases), false, 'соседняя тема обычная');
  assert.equal(registerServiceThread(aliases, 'alerts', '-100', 999), false, 'дважды не перетираем');
  assert.equal(aliases.get('alerts').threadId, 511);
  assert.equal(registerServiceThread(aliases, 'x', '-100', 0), false, 'без id — отказ');
})
