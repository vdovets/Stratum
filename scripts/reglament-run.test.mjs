/**
 * @file test reglament-run.test.mjs
 * @role Проверка infra/reglament/run.sh: долг в ledger при ненулевом коде
 *       заводится один раз, пока открыт; повтор пишется только в лог/журнал.
 * @run node --test scripts/reglament-run.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RUN = join(ROOT, 'infra', 'reglament', 'run.sh');

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'reglament-run-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const docker = join(bin, 'docker');
  writeFileSync(docker, '#!/bin/sh\nexit "${FAKE_DOCKER_RC:-0}"\n');
  chmodSync(docker, 0o755);
  const ledger = join(dir, 'ledger.md');
  writeFileSync(ledger, '');
  return { dir, ledger };
}

function run(sb, id, rc, cmd = 'true') {
  const res = spawnSync('bash', [RUN, id, cmd], {
    env: {
      ...process.env,
      PATH: `${join(sb.dir, 'bin')}:${process.env.PATH}`,
      FAKE_DOCKER_RC: String(rc),
      REGLAMENT_LOG: join(sb.dir, 'run.log'),
      REGLAMENT_LOCK: join(sb.dir, 'run.lock'),
      REGLAMENT_LEDGER: sb.ledger,
      REGLAMENT_LOGS_DIR: join(sb.dir, 'logs'),
      REGLAMENT_RUNS: join(sb.dir, 'runs.jsonl'),
    },
    encoding: 'utf8',
  });
  return { status: res.status, stderr: res.stderr, stdout: res.stdout };
}

test('падение заводит одну строку долга; повтор при открытом долге — без новой строки', () => {
  const sb = sandbox();
  const first = run(sb, 'host-pulse', 1);
  assert.equal(first.status, 1);
  const second = run(sb, 'host-pulse', 1);
  assert.equal(second.status, 1);
  const ledger = readFileSync(sb.ledger, 'utf8').trim().split('\n');
  assert.equal(ledger.length, 1);
  assert.match(ledger[0], /^- \[ \] P2\. \d{4}-\d{2}-\d{2} регламент host-pulse упал: код 1/);
  const runs = readFileSync(join(sb.dir, 'runs.jsonl'), 'utf8').trim().split('\n');
  assert.equal(runs.length, 2);
  assert.match(second.stderr, /открытый долг уже есть/);
});

test('код 0 не пишет долг', () => {
  const sb = sandbox();
  const res = run(sb, 'host-pulse', 0);
  assert.equal(res.status, 0);
  assert.equal(readFileSync(sb.ledger, 'utf8'), '');
});

test('закрытый долг [x] не мешает завести новый', () => {
  const sb = sandbox();
  writeFileSync(sb.ledger, '- [x] P2. 2026-12-16 регламент host-pulse упал: код 1 — /var/log/reglament-host-pulse.log\n');
  const res = run(sb, 'host-pulse', 1);
  assert.equal(res.status, 1);
  const lines = readFileSync(sb.ledger, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^- \[ \] P2\. .* регламент host-pulse упал: код 1/);
});

test('долг другой задачи не подавляет новую строку', () => {
  const sb = sandbox();
  run(sb, 'host-pulse', 1);
  run(sb, 'plane-am', 1);
  const lines = readFileSync(sb.ledger, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /регламент plane-am упал/);
});

test('тот же id с другим кодом заводит новую строку', () => {
  const sb = sandbox();
  run(sb, 'host-pulse', 1);
  run(sb, 'host-pulse', 2);
  const lines = readFileSync(sb.ledger, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /регламент host-pulse упал: код 2/);
});
