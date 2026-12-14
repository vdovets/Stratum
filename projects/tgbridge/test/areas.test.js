/**
 * @file test/areas.test.js
 * @role Тесты меток рабочих областей и имён тем.
 * @uses src/lib/areas
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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


test('topicName: имя темы workspace · папка · сессия по снимку реестра', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'areas-'));
  const file = path.join(dir, 'registry.json');
  fs.writeFileSync(file, JSON.stringify({ rows: [{ session: 's-1', area: 'ТГ Бот', folder: 'ТГ Бот' }] }));
  const old = process.env.REGISTRY_SNAPSHOT;
  process.env.REGISTRY_SNAPSHOT = file;
  try {
    assert.equal(topicName('/workspace', 'Моя сессия', 's-1'), 'workspace · ТГ Бот · Моя сессия');
  } finally {
    if (old === undefined) delete process.env.REGISTRY_SNAPSHOT; else process.env.REGISTRY_SNAPSHOT = old;
  }
});
