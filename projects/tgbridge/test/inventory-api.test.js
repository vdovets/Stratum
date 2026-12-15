/**
 * @file test/inventory-api.test.js
 * @role Инвентаризация в мосте: состояние, регламент, запуск (без сети/секретов).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('../src/features/inventory-api');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-api-'));
  const workspace = path.join(dir, 'workspace');
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(path.join(workspace, 'docs', 'recon'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'docs', 'recon', 'inventory.json'), JSON.stringify({
    generatedAt: '2026-12-15T06:00:00.000Z', commit: 'abc1234',
    totals: { files: 10, bytes: 100, modules: 2, pages: 3, entities: 4, hash: 'f'.repeat(64) },
    modules: [{ id: 'PL-01', name: '@stratum/a', version: '0.1.0', files: 1, hash: 'a'.repeat(64), status: '✅' }],
  }));
  return { dir, workspace, dataDir };
}

test('getState: читает снимок и честно отдаёт пустое состояние без снимка', () => {
  const f = fixture();
  try {
    const state = api.getState({ workspace: f.workspace, dataDir: f.dataDir }, Date.parse('2026-12-15T08:00:00Z'));
    assert.equal(state.ok, true);
    assert.equal(state.summary.files, 10);
    assert.equal(state.snapshot, true);
    assert.equal(state.modules[0].id, 'PL-01');
    assert.equal(state.lastRun, '2026-12-15T06:00:00.000Z');
    const empty = api.getState({ workspace: path.join(f.dir, 'missing'), dataDir: f.dataDir });
    assert.equal(empty.ok, true);
    assert.equal(empty.snapshot, false);
    assert.equal(empty.summary, null);
    assert.deepEqual(empty.modules, []);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('saveSchedule: валидирует интервал и сохраняет enabled', () => {
  const f = fixture();
  try {
    const state = api.saveSchedule({ enabled: true, intervalMinutes: 360 }, { workspace: f.workspace, dataDir: f.dataDir }, Date.parse('2026-12-15T08:00:00Z'));
    assert.equal(state.schedule.enabled, true);
    assert.equal(state.schedule.intervalMinutes, 360);
    assert.equal(state.nextRun, '2026-12-15T12:00:00.000Z');
    assert.throws(() => api.validateSchedule({ enabled: true, intervalMinutes: 5 }), /intervalMinutes/);
    assert.throws(() => api.validateSchedule(null), /объект/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('runInventory: запускает фиксированный скрипт, отчеты и обновляет дату', async () => {
  const f = fixture();
  try {
    const calls = [];
    const exec = async (file, args) => { calls.push({ file, args }); return { stdout: '', stderr: '' }; };
    const now = Date.parse('2026-12-15T08:00:00Z');
    const result = await api.runInventory({ workspace: f.workspace, dataDir: f.dataDir, exec }, now);
    assert.equal(result.ok, true);
    assert.equal(calls.length, 3);
    assert.ok(calls[0].args[0].endsWith('/scripts/inventory.mjs'));
    assert.ok(calls[0].args.includes('--write'));
    assert.ok(calls[1].args[0].endsWith('/scripts/recon-tg.mjs'));
    assert.ok(calls[1].args.includes('--no-alert'));
    assert.ok(calls[2].args[0].endsWith('/scripts/recon-mail.mjs'));
    assert.equal(result.report.telegram, 'ok');
    assert.equal(result.report.mail, 'ok');
    assert.equal(result.state.lastRun, new Date(now).toISOString());
    const again = await api.runInventory({ workspace: f.workspace, dataDir: f.dataDir, exec }, now + 1000);
    assert.equal(again.ok, false);
    assert.match(again.error, /5 минут/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('runInventory: сбой отчёта не скрывается, снимок всё равно записан', async () => {
  const f = fixture();
  try {
    let n = 0;
    const exec = async () => { n += 1; if (n === 1) return { stdout: '', stderr: '' }; throw new Error('канал недоступен'); };
    const result = await api.runInventory({ workspace: f.workspace, dataDir: f.dataDir, exec }, Date.parse('2026-12-15T09:00:00Z'));
    assert.equal(result.ok, true);
    assert.match(result.report.telegram, /failed/);
    assert.match(result.report.mail, /failed/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('tick: регламент не запускается выключенным и запускается по сроку', async () => {
  const f = fixture();
  try {
    const off = await api.tick({ workspace: f.workspace, dataDir: f.dataDir }, Date.parse('2026-12-15T08:00:00Z'));
    assert.equal(off.ran, false);
    api.saveSchedule({ enabled: true, intervalMinutes: 60 }, { workspace: f.workspace, dataDir: f.dataDir });
    let ran = 0;
    const early = await api.tick({ workspace: f.workspace, dataDir: f.dataDir }, Date.parse('2026-12-15T06:30:00Z'), async () => { ran += 1; return { ok: true }; });
    assert.equal(early.ran, false);
    const due = await api.tick({ workspace: f.workspace, dataDir: f.dataDir }, Date.parse('2026-12-15T07:30:00Z'), async () => { ran += 1; return { ok: true }; });
    assert.equal(due.ran, true);
    assert.equal(ran, 1);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('originAllowed: только портал и localhost', () => {
  assert.equal(api.originAllowed({ headers: { origin: 'https://core.offlinenet.io' } }), true);
  assert.equal(api.originAllowed({ headers: { origin: 'https://evil.example' } }), false);
  assert.equal(api.originAllowed({ headers: {} }), false);
});
