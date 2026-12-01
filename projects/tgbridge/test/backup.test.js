/**
 * @file test/backup.test.js
 * @role Тесты ежедневного отчёта о бэкапах: время МСК, привязка темы, отправка и идемпотентность.
 * @uses src/features/backup
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-backup-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackupReporter, mskParts, REPORT_HOUR_MSK } = require('../src/features/backup');

function makeReporter(overrides = {}) {
  const sent = [];
  const reporter = createBackupReporter({
    opsRun: async () => '📦 снапшотов: 7',
    send: async (chatId, threadId, text) => { sent.push({ chatId, threadId, text }); return { ok: true }; },
    now: () => new Date('2026-12-01T04:00:00Z'), // 07:00 МСК
    log: { error() {} },
    ...overrides,
  });
  return { reporter, sent };
}

test('mskParts: время считается по Москве, а не по TZ контейнера', () => {
  assert.deepEqual(mskParts(new Date('2026-12-01T03:30:00Z')), { date: '2026-12-01', hour: 6, minute: 30 });
  assert.deepEqual(mskParts(new Date('2026-12-01T21:10:00Z')), { date: '2026-12-02', hour: 0, minute: 10 });
});

test('shouldReport: только после REPORT_HOUR_MSK и один раз в сутки', () => {
  const early = makeReporter({ now: () => new Date('2026-12-01T02:00:00Z') }); // 05:00 МСК
  early.reporter.bindBackupTopic(42, 7);
  assert.equal(early.reporter.shouldReport(), false);
  assert.ok(REPORT_HOUR_MSK > 0);

  const due = makeReporter();
  due.reporter.bindBackupTopic(42, 7);
  assert.equal(due.reporter.shouldReport(), true);
});

test('без привязанной темы отчёт не отправляется', async () => {
  const { reporter, sent } = makeReporter();
  reporter.clearBackupTopic();
  const result = await reporter.sendBackupReport({ force: true });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'no-target');
  assert.equal(sent.length, 0);
});

test('отчёт уходит в привязанную тему и не повторяется в тот же день', async () => {
  const { reporter, sent } = makeReporter();
  const key = reporter.bindBackupTopic(-1001, 55);
  assert.equal(key, '-1001:55');

  const first = await reporter.sendBackupReport({ force: true });
  assert.equal(first.ok, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, -1001);
  assert.equal(sent[0].threadId, 55);
  assert.match(sent[0].text, /Бэкапы за 2026-12-01/);
  assert.match(sent[0].text, /снапшотов/);

  const second = await reporter.sendBackupReport();
  assert.equal(second.error, 'not-due');
  assert.equal(sent.length, 1);
});
