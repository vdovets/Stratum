/**
 * @file test/topics.test.js
 * @role Тесты защиты служебных тем от переименования, привязки и закрытия по архиву.
 * @uses src/lib/topics
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isProtectedTopicName, isProtectedRecord } = require('../src/lib/topics');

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
