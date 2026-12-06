import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAudit } from '../src/audit.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-audit-'));
}

test('аудит пишет JSONL с полями контракта и без содержимого', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'audit.jsonl');
  const audit = createAudit({ file });
  await audit.write({ client: 'dsh', tool: 'recent_signals', args_hash: 'abc123', duration_ms: 12, status: 'ok' });
  const [line] = fs.readFileSync(file, 'utf8').trim().split('\n');
  const entry = JSON.parse(line);
  assert.deepEqual(Object.keys(entry).sort(), ['args_hash', 'client', 'duration_ms', 'status', 'tool', 'ts']);
  assert.equal(entry.client, 'dsh');
  assert.equal(entry.tool, 'recent_signals');
  assert.equal(entry.duration_ms, 12);
  assert.match(entry.ts, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(!line.includes('limit'), 'аргументы в аудит не попадают');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('аудит ротирует файл по размеру и хранит историю', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'audit.jsonl');
  const audit = createAudit({ file, maxBytes: 120, keep: 2 });
  await audit.write({ client: 'a', tool: null, args_hash: null, duration_ms: 0, status: 'ok' });
  await audit.write({ client: 'b', tool: null, args_hash: null, duration_ms: 0, status: 'ok' });
  await audit.write({ client: 'c', tool: null, args_hash: null, duration_ms: 0, status: 'ok' });
  assert.ok(fs.existsSync(`${file}.1`), 'старый файл переименован');
  const current = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(current.length, 1);
  assert.equal(JSON.parse(current[0]).client, 'c');
});

test('ошибка аудита не валит запрос', async () => {
  const blocker = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-block-')) + '/файл';
  fs.writeFileSync(blocker, '');
  const audit = createAudit({ file: `${blocker}/audit.jsonl` });
  const line = await audit.write({ client: 'x' });
  assert.equal(line.client, 'x');
  assert.equal(line.status, 'ok');
});
