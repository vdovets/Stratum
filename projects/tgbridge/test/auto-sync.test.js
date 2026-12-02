/**
 * @file test/auto-sync.test.js
 * @role Список областей авто-синхронизации: нумерация, отметки вкл/выкл, объединение.
 * @uses src/features/sessions
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');

const { autoSyncView } = require('../src/features/sessions');

test('список областей: номера и отметки вкл/выкл', () => {
  const lines = autoSyncView(['/workspace/projects/crypto', '/workspace'], ['/workspace']).split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], '1. /workspace — 🟢 вкл');
  assert.equal(lines[1], '2. /workspace/projects/crypto — ⚪ выкл');
});

test('включённая область без живых сессий остаётся в списке', () => {
  assert.equal(autoSyncView([], ['/workspace/old']), '1. /workspace/old — 🟢 вкл');
});

test('пустой список говорит об этом прямо', () => {
  assert.match(autoSyncView([], []), /Областей пока нет/);
});

test('unmappedReport не предлагает subagent-сессии для тем', () => {
  const { unmappedReport } = require('../src/features/sessions');
  const items = [
    { sessionId: 'session-a', cwd: '/workspace', projections: { values: { title: 'A' } } },
    { sessionId: 'ccdc-sub', parentSessionId: 'session-a', cwd: '/workspace', projections: { values: { title: 'S', subagent: { mode: 'continuable' } } } },
  ];
  const { candidates } = unmappedReport({
    items, bindingRows: [], archived: new Set(), chatId: 42, limit: 10,
  });
  assert.deepEqual(candidates.map((c) => c.sessionId), ['session-a']);
});
