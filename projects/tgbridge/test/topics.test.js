/**
 * @file test/topics.test.js
 * @role Тесты защиты служебных тем от переименования и привязки.
 * @uses src/lib/topics
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isProtectedTopicName, isProtectedRecord } = require('../src/lib/topics');

test('служебные темы защищены по имени', () => {
  assert.equal(isProtectedTopicName('Алерты'), true);
  assert.equal(isProtectedTopicName('workspace · Кросс-тест отчёт'), true);
  assert.equal(isProtectedTopicName('кросс-тест'), true);
});

test('обычные темы не защищены', () => {
  assert.equal(isProtectedTopicName('workspace · btc'), false);
  assert.equal(isProtectedTopicName(''), false);
  assert.equal(isProtectedTopicName('Алерты и метрики'), true);
});

test('запись с защищённым topicName не трогается', () => {
  assert.equal(isProtectedRecord({ topicName: 'workspace · Алерты' }), true);
  assert.equal(isProtectedRecord({ topicName: 'workspace · deploy' }), false);
  assert.equal(isProtectedRecord(null), false);
});
