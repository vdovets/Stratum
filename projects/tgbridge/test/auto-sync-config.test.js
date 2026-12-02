/**
 * @file test/auto-sync-config.test.js
 * @role Авто-синхронизация «из коробки»: области из AUTO_SYNC_AREAS и тихий обрыв archive list.
 * @uses src/features/sessions, src/config, src/store
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.BRIDGE_STATE_FILE = require('node:path').join(require('node:os').tmpdir(), `autosync-${process.pid}.json`);
process.env.AUTO_SYNC_AREAS = '/workspace, /workspace/projects/crypto';

const test = require('node:test');
const assert = require('node:assert/strict');

// DSH не нужен: подменяем клиент до загрузки сессий. Режим переключаем между тестами.
let streamMode = 'aborted';
const clientPath = require.resolve('../src/dsh/client');
require.cache[clientPath] = {
  id: clientPath,
  filename: clientPath,
  loaded: true,
  exports: {
    getApi: async () => ({
      stream: async () => {
        if (streamMode === 'aborted') throw new Error('aborted');
        throw new Error('boom');
      },
    }),
  },
};

const { state } = require('../src/store');
const { applyConfiguredAreas, autoAreas, archivedSessionIds } = require('../src/features/sessions');

test('области из AUTO_SYNC_AREAS включаются в state', () => {
  state.autoSync = [];
  const added = applyConfiguredAreas();
  assert.equal(added, 2);
  assert.deepEqual(autoAreas(), ['/workspace', '/workspace/projects/crypto']);
});

test('повторный старт не дублирует и не плодит записи', () => {
  assert.equal(applyConfiguredAreas(), 0);
  assert.deepEqual(autoAreas(), ['/workspace', '/workspace/projects/crypto']);
});

test('ручное выключение не отменяется самим applyConfiguredAreas без env', () => {
  state.autoSync = ['/workspace'];
  assert.equal(applyConfiguredAreas([]), 0);
  assert.deepEqual(autoAreas(), ['/workspace']);
});

test('archive list: штатный обрыв не пишет ошибку в лог', async () => {
  streamMode = 'aborted';
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    const ids = await archivedSessionIds();
    assert.equal(ids.size, 0);
  } finally {
    console.error = original;
  }
  assert.equal(lines.filter((l) => l.includes('archive list')).length, 0);
});

test('archive list: настоящая ошибка логируется', async () => {
  streamMode = 'boom';
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    await archivedSessionIds();
  } finally {
    console.error = original;
  }
  assert.equal(lines.filter((l) => l.includes('archive list: boom')).length, 1);
});
