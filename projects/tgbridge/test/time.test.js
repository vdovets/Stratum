/**
 * @file test/time.test.js
 * @role Тесты разбора времени напоминаний.
 * @uses src/lib/time
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseWhen } = require('../src/lib/time');

test('parseWhen: относительное время', () => {
  const now = Date.now();
  assert.ok(Math.abs(parseWhen('10m') - (now + 10 * 60000)) < 2000);
  assert.ok(Math.abs(parseWhen('2h') - (now + 2 * 3600000)) < 2000);
  assert.ok(Math.abs(parseWhen('1d') - (now + 86400000)) < 2000);
});

test('parseWhen: время суток всегда в будущем', () => {
  assert.ok(parseWhen('18:30') > Date.now());
});

test('parseWhen: абсолютная дата', () => {
  const expected = new Date(2026, 11, 1, 9, 0, 0, 0).getTime();
  assert.equal(parseWhen('2026-12-01 09:00'), expected);
});

test('parseWhen: мусор даёт 0', () => {
  assert.equal(parseWhen('завтра'), 0);
  assert.equal(parseWhen(''), 0);
});
