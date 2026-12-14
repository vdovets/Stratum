/**
 * @file test/registry-json.test.js
 * @role Маршрут GET /registry.json: тот же снимок реестра, что у /registry, но JSON
 *       для витрин вне Telegram; без снимка — 503 и честная причина.
 * @uses src/features/registry-json
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const { payload, handle } = require('../src/features/registry-json');

function workdirWith(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-registry-json-'));
  fs.mkdirSync(path.join(dir, 'inbox', 'registry'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'inbox', 'registry', 'registry.json'), JSON.stringify(data), 'utf8');
  return dir;
}

function fakeRes() {
  const out = { status: 0, headers: null, body: '' };
  return {
    writeHead(status, headers) { out.status = status; out.headers = headers; },
    end(body) { out.body = body; },
    out,
  };
}

const SNAPSHOT = {
  day: '2026-12-14',
  areas: { workspace: 'Stratum chat ai' },
  rows: [
    { area: 'workspace', theme: 'Крипта', topic: 'workspace · Крипта', thread: 3, chatId: -1003959616343, id: 'SES-28', session: 'session-abc12345', status: 'живая', task: 'SES-28 · В работе', flags: [] },
    { area: 'workspace', theme: 'Без сессии', thread: 4, chatId: -1003959616343, status: 'нет сессии', flags: ['задача без сессии'] },
    { area: 'journal', theme: 'Без номера', thread: null, status: 'архив', flags: ['нет номера'] },
    { area: 'workspace', theme: 'Смешанная', thread: 5, chatId: -1003959616343, status: 'живая', flags: ['номер из состояния', 'архив, задача «В работе»'] },
  ],
};

test('payload отдаёт строки, счётчики и время снимка', () => {
  const dir = workdirWith(SNAPSHOT);
  const now = Date.now();
  const out = payload({ workdir: dir, now });
  assert.equal(out.ok, true);
  assert.equal(out.day, '2026-12-14');
  assert.equal(out.rows.length, 4);
  assert.equal(out.counts.total, 4);
  assert.equal(out.counts.withTopic, 3);
  // Оси независимы: строка 4 попала в обе (действие + неполный флаг).
  assert.equal(out.counts.actionable, 2);
  assert.equal(out.counts.incomplete, 2);
  assert.equal(out.stale, false);
  assert.match(out.updatedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('снимок старше 15 минут помечается stale', () => {
  const dir = workdirWith(SNAPSHOT);
  const later = Date.now() + 16 * 60 * 1000;
  assert.equal(payload({ workdir: dir, now: later }).stale, true);
});

test('без снимка payload честно говорит ok:false, handle отвечает 503', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-registry-empty-'));
  assert.equal(payload({ workdir: dir }).ok, false);
  const res = fakeRes();
  handle({ method: 'GET', url: '/registry.json' }, res, { workdir: dir });
  assert.equal(res.out.status, 503);
  assert.equal(JSON.parse(res.out.body).ok, false);
});

test('со снимком handle отвечает 200 и JSON без кеша', () => {
  const dir = workdirWith(SNAPSHOT);
  const res = fakeRes();
  handle({ method: 'GET', url: '/registry.json' }, res, { workdir: dir });
  assert.equal(res.out.status, 200);
  assert.equal(res.out.headers['cache-control'], 'no-store');
  assert.equal(JSON.parse(res.out.body).counts.total, 4);
});
