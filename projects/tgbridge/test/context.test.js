/**
 * @file test/context.test.js
 * @role Оценка контекста: занято по usage последнего шага, процент по окну модели.
 * @uses src/lib/context
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { contextUsed, contextWindowOf, contextLine } = require('../src/lib/context');

const plain = (s) => String(s).replace(/\u00a0/g, ' ');

test('contextUsed: вход + кэш-чтение + кэш-запись', () => {
  assert.equal(contextUsed({ inputTokens: 350, cacheReadTokens: 224128, cacheWriteTokens: 0 }), 224478);
  assert.equal(contextUsed({ uncachedInputTokens: 100, cacheReadTokens: 900 }), 1000);
  assert.equal(contextUsed({}), 0);
});

test('contextWindowOf: официальные модели знают окно, сторонние — нет', () => {
  assert.equal(contextWindowOf('deepseek-flash'), 1048576);
  assert.equal(contextWindowOf('deepseek-v4-pro'), 1048576);
  assert.equal(contextWindowOf('gpt-5'), null);
});

test('contextLine: проценты и остаток для официальной модели', () => {
  const line = plain(contextLine({ inputTokens: 350, cacheReadTokens: 224128 }, 'deepseek-flash'));
  assert.match(line, /контекст: ~224 478 из 1 048 576 \(21%\)/);
  assert.match(line, /свободно 824 098/);
});

test('contextLine: без окна модели — только токены, без выдуманного процента', () => {
  const line = plain(contextLine({ inputTokens: 350, cacheReadTokens: 224128 }, 'gpt-5'));
  assert.match(line, /~224 478 токенов \(окно модели неизвестно\)/);
  assert.doesNotMatch(line, /%/);
});

test('contextLine: без usage строки нет', () => {
  assert.equal(contextLine({}, 'deepseek-flash'), null);
});
