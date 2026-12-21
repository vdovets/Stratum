import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseGatewayUfw,
  evaluateSynthetic,
  parseArgs,
  offlineCheck,
  REQUIRED_HOST_SCRIPTS,
} from './dns-resilience-audit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'dns-resilience-audit.mjs');

const ufwOk = [
  '==UFW==',
  'Status: active',
  '',
  'To                         Action      From',
  '[ 1] 172.20.0.1 8099/tcp   ALLOW IN    172.20.0.0/16',
  '[ 2] 172.20.0.1 8410/tcp   ALLOW IN    172.20.0.0/16',
  '[ 3] 172.20.0.1 8411/tcp   ALLOW IN    172.20.0.0/16',
  '==DOCKER-USER==',
  '-N DOCKER-USER',
  '==LISTEN==',
  'LISTEN 0 128 172.20.0.1:8410 0.0.0.0:*',
  'LISTEN 0 128 172.20.0.1:8411 0.0.0.0:*',
  'LISTEN 0 128 172.20.0.1:8099 0.0.0.0:*',
  'LISTEN 0 128 172.20.0.1:11434 0.0.0.0:*',
  '',
].join('\n');

test('parseGatewayUfw: активный ufw, три правила, пустой DOCKER-USER, слушатель', () => {
  const r = parseGatewayUfw(ufwOk);
  assert.equal(r.ok, true);
  assert.match(r.detail, /listeners=4\/4/);
});

test('parseGatewayUfw: ловит выключенный ufw, пропавшее правило и правила DOCKER-USER', () => {
  const off = parseGatewayUfw(ufwOk.replace('Status: active', 'Status: inactive'));
  assert.equal(off.ok, false);
  assert.match(off.missing.join(','), /ufw inactive/);
  const noRule = parseGatewayUfw(ufwOk.replace(/.*8410\/tcp.*\n/, ''));
  assert.equal(noRule.ok, false);
  assert.match(noRule.missing.join(','), /8410/);
  const du = parseGatewayUfw(ufwOk.replace('-N DOCKER-USER', '-N DOCKER-USER\n-A DOCKER-USER -j DROP'));
  assert.equal(du.ok, false);
  assert.match(du.missing.join(','), /DOCKER-USER rules=1/);
  const noListen = parseGatewayUfw(ufwOk.replace(/.*172\.20\.0\.1:11434.*\n/, ''));
  assert.equal(noListen.ok, false);
  assert.match(noListen.missing.join(','), /listener 172\.20\.0\.1:11434/);
});

test('evaluateSynthetic: 200/401 ok; 502/504 и неожиданный код — FAIL', () => {
  assert.equal(evaluateSynthetic([
    { name: 'a', status: 200, expected: [200] },
    { name: 'b', status: 401, expected: [200, 302, 401] },
  ]).ok, true);
  const r = evaluateSynthetic([
    { name: 'p', status: 502, expected: [200] },
    { name: 'q', status: 200, expected: [200] },
  ]);
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].name, 'p');
  assert.equal(evaluateSynthetic([{ name: 'x', status: 504, expected: [200] }]).ok, false);
  assert.equal(evaluateSynthetic([{ name: 'y', status: 403, expected: [200] }]).ok, false);
});

test('parseArgs: по умолчанию офлайн, сеть только с --live', () => {
  assert.equal(parseArgs([]).mode, 'offline');
  assert.equal(parseArgs(['--check']).mode, 'offline');
  assert.equal(parseArgs(['--offline', '--json']).mode, 'offline');
  assert.equal(parseArgs(['--offline', '--json']).json, true);
  assert.equal(parseArgs(['--live', '--alert']).mode, 'live');
  assert.match(parseArgs(['--alert']).error, /--live/);
  assert.match(parseArgs(['--live', '--check']).error, /несовместимые режимы/);
  assert.match(parseArgs(['--bogus']).error, /неизвестный аргумент/);
  assert.match(parseArgs(['--scripts-dir']).error, /--scripts-dir/);
  assert.equal(parseArgs(['--scripts-dir', 'fixtures']).scriptsDir, 'fixtures');
});

test('offlineCheck: проходит на настоящих скриптах и падает при отсутствии одного из них', () => {
  const ok = offlineCheck({ scriptsDir: HERE });
  assert.equal(ok.ok, true);
  assert.equal(ok.results.length, 2);
  assert.equal(ok.results[0].name, 'host_scripts');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dns-audit-fixture-'));
  for (const name of REQUIRED_HOST_SCRIPTS.slice(0, -1)) fs.writeFileSync(path.join(dir, name), '#!/bin/sh\nexit 0\n');
  const fail = offlineCheck({ scriptsDir: dir });
  assert.equal(fail.ok, false);
  assert.match(fail.results[0].detail, new RegExp(REQUIRED_HOST_SCRIPTS.at(-1).replace('.', '\\.')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('CLI --check: офлайн, без SSH/HTTP, JSON с mode=offline и код 0', () => {
  const res = spawnSync(process.execPath, [SCRIPT, '--check', '--json'], {
    cwd: path.join(HERE, '..'),
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...process.env,
      DNS_AUDIT_HOST: 'unreachable.invalid',
      SSH_KEY: '/nonexistent/key',
    },
  });
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.equal(out.mode, 'offline');
  assert.equal(out.ok, true);
  assert.deepEqual(out.results.map((r) => r.name), ['host_scripts', 'probe_definitions']);
  assert.doesNotMatch(res.stdout, /npm_keepalive|proxy_net|gateway_ufw|synthetic_http/);
});

test('CLI --check: не зовёт SSH и не ходит в сеть (отсутствует ssh в PATH не мешает)', () => {
  const res = spawnSync(process.execPath, [SCRIPT, '--json'], {
    cwd: path.join(HERE, '..'),
    encoding: 'utf8',
    timeout: 15000,
    env: {
      ...process.env,
      PATH: path.join(os.tmpdir(), 'no-ssh-path'),
      DNS_AUDIT_HOST: 'unreachable.invalid',
      SSH_KEY: '/nonexistent/key',
    },
  });
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.equal(out.mode, 'offline');
  assert.equal(out.ok, true);
});

test('CLI --alert без --live — отказ до любых проверок', () => {
  const res = spawnSync(process.execPath, [SCRIPT, '--alert'], {
    cwd: path.join(HERE, '..'),
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(res.status, 2);
  assert.match(res.stderr, /--live/);
  assert.equal(res.stdout, '');
});
