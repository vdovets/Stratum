/**
 * @file test/areas.test.js
 * @role Тесты меток рабочих областей и имён тем.
 * @uses src/lib/areas
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { areaLabel, topicName, areaMatches } = require('../src/lib/areas');

test('areaLabel: корень рабочей папки — workspace', () => {
  assert.equal(areaLabel('/workspace'), 'workspace');
  assert.equal(areaLabel('/workspace/'), 'workspace');
});

test('areaLabel: подкаталог — его имя', () => {
  assert.equal(areaLabel('/workspace/projects/tgbridge'), 'tgbridge');
});

test('topicName: метка области + название, не длиннее 120', () => {
  const name = topicName('/workspace/projects/tgbridge', 'x'.repeat(500));
  assert.ok(name.length <= 120);
  assert.ok(name.startsWith('tgbridge · '));
});

test('areaMatches: совпадение и вложенность, но не сосед', () => {
  assert.equal(areaMatches('/workspace/projects/tgbridge', '/workspace/projects/tgbridge'), true);
  assert.equal(areaMatches('/workspace/projects/tgbridge/src', '/workspace/projects/tgbridge'), true);
  assert.equal(areaMatches('/workspace/projects/crypto', '/workspace/projects/tgbridge'), false);
  assert.equal(areaMatches('', '/workspace'), false);
});
