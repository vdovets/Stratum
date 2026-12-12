/**
 * @file test host-pulse.test.mjs
 * @role Проверка текста ночного отчёта «Хост»: норма — одна строка, проблема —
 *       карточка с причиной. Сеть не трогается: проверяются чистые функции
 *       `problems` и `formatReport` из scripts/host-pulse.mjs.
 * @run node --test scripts/host-pulse.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { problems, formatReport } from './host-pulse.mjs';

const healthy = () => ({
  docker: {
    os: 'Ubuntu 26.04.1 LTS',
    kernel: '7.0.0-44-generic',
    containers: 36,
    running: 35,
    stopped: ['plane-migrator-1'],
    unhealthy: [],
    stacks: 18,
    stacksBroken: [],
    dockerGb: 24.2,
    cacheGb: 5.7,
  },
  kuma: { total: 22, red: [], down: 0 },
  ops: { snapshots: 13, lastSnapshot: '2026-12-12T03:30:10+01:00', backupExit: 0, diskTotal: '151G', diskUsed: '39G', diskPercent: 28 },
});

test('норма — одна короткая строка, без списка фактов', () => {
  const text = formatReport(healthy(), new Date('2026-12-13T07:30:00Z'));
  assert.equal(text.split('\n').length, 1);
  assert.match(text, /^✅ Хост в норме/);
  assert.match(text, /контейнеры 35\/36/);
  assert.match(text, /Kuma 22\/22/);
  assert.equal(problems(healthy()).length, 0);
});

test('остановленный одноразовый контейнер не считается проблемой', () => {
  assert.equal(problems(healthy()).length, 0);
});

test('красный монитор даёт карточку с именем и временем', () => {
  const d = healthy();
  d.kuma.red = [{ id: '14', name: 'Бэкап restic', status: 0, time: '2026-12-12 04:07:53.034' }];
  const text = formatReport(d, new Date('2026-12-13T07:30:00Z'));
  assert.ok(text.split('\n').length > 1);
  assert.match(text, /монитор «Бэкап restic» лежит с 2026-12-12 04:07/);
  assert.equal(problems(d).length, 1);
});

test('код бэкапа, занятый диск, стек и unhealthy — отдельные строки причин', () => {
  const d = healthy();
  d.ops.backupExit = 1;
  d.ops.diskPercent = 91;
  d.docker.stacksBroken = ['monitor'];
  d.docker.unhealthy = ['plane-web'];
  const bad = problems(d).join(' | ');
  assert.match(bad, /бэкап вышел с кодом 1/);
  assert.match(bad, /диск занят 91%/);
  assert.match(bad, /стек «monitor» не активен/);
  assert.match(bad, /контейнер «plane-web» unhealthy/);
});

test('нет данных ops-runner — отчёт строится, диск помечен «нет данных»', () => {
  const d = healthy();
  d.ops = {};
  d.kuma.red = [{ id: '14', name: 'Бэкап restic', status: 0, time: null }];
  const text = formatReport(d, new Date('2026-12-13T07:30:00Z'));
  assert.match(text, /Диск: нет данных/);
  const ok = formatReport({ ...healthy(), kuma: { total: 1, red: [{ id: '1', name: 'X', status: 0, time: null }] } });
  assert.match(ok, /Диск: 39G из 151G \(28%\)/);
  assert.match(text, /снапшотов —/);
});
