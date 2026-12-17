/**
 * @file test/format.test.js
 * @role Общие форматы (долг P3): дата «07.12 13:32» по МСК и ссылка на сообщение
 *       индекса — один источник вместо копий.
 * @uses src/lib/format
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
const fmt = require('../src/lib/format');

test('format.stamp: МСК, без запятой, пустое значение — пусто', () => {
  assert.equal(fmt.stamp(Date.UTC(2026, 11, 7, 10, 32)), '07.12 13:32');
  assert.equal(fmt.stamp(0), '');
  assert.equal(fmt.stamp('bad'), '');
});

test('format.messageUrl: только числовой messageId', () => {
  assert.equal(fmt.messageUrl({ chatId: -1001234567890, threadId: 5, messageId: 77 }),
    'https://t.me/c/1234567890/5/77');
  assert.equal(fmt.messageUrl({ chatId: 1, threadId: 2, messageId: 'legacy-message:1' }), '');
});
