#!/usr/bin/env node
// Trivy triage (0 AI): разбирает /var/lib/stratum/trivy-report.md, ранжирует
// образы по fixable и делит на custom/base/upstream для плана обновлений.
// Запуск: node scripts/trivy-triage.mjs [--file path] [--json] [--top N]
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const REPORT = '/var/lib/stratum/trivy-report.md';

export function parseReport(md) {
  const rows = [];
  for (const line of String(md || '').split('\n')) {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/);
    if (!m) continue;
    rows.push({ image: m[1], critical: Number(m[2]), high: Number(m[3]), fixable: Number(m[4]) });
  }
  const total = (String(md || '').match(/CRITICAL=(\d+),\s*HIGH=(\d+)За|CRITICAL=(\d+),\s*HIGH=(\d+)/) || []);
  return { rows, totalFixable: rows.reduce((s, r) => s + r.fixable, 0), totalCrit: rows.reduce((s, r) => s + r.critical, 0), totalHigh: rows.reduce((s, r) => s + r.high, 0) };
}
export function classify(image) {
  if (image.startsWith('stratum/')) return 'custom';
  if (/^(node:|nginx:|postgres:|python:|rabbitmq:|valkey\/|timescale\/|pgsty\/|ollama\/|alpine:)/.test(image)) return 'base';
  if (/:stable$/.test(image)) return 'pinned-stable';
  return 'upstream';
}
export function triage(report) {
  const rows = report.rows.map((r) => ({ ...r, kind: classify(r.image) }))
    .sort((a, b) => b.fixable - a.fixable || b.critical - a.critical || b.high - a.high || a.image.localeCompare(b.image));
  const groups = { custom: [], base: [], 'pinned-stable': [], upstream: [] };
  for (const r of rows) groups[r.kind].push(r);
  const roles = {
    custom: 'пересобрать из обновлённых базовых образов (PR + staging/canary)',
    base: 'обновить базовый тег и пересобрать зависящие custom-образы',
    'pinned-stable': 'проверить свежий stable-релиз upstream; обновлять через PR/Portainer с бэкапом',
    upstream: 'проверить новый тег upstream; обновлять по одному с проверкой',
  };
  return { rows, groups, roles, totalFixable: report.totalFixable, totalCrit: report.totalCrit, totalHigh: report.totalHigh };
}
export function render(result, top = 12) {
  const lines = [];
  lines.push(`Trivy triage: образов=${result.rows.length}, HIGH/CRITICAL=${result.totalCrit + result.totalHigh} (CRITICAL=${result.totalCrit}, HIGH=${result.totalHigh}), fixable=${result.totalFixable}`);
  lines.push('');
  lines.push(`Топ-${top} по fixable:`);
  for (const r of result.rows.slice(0, top)) lines.push(`- ${r.image}: fixable=${r.fixable}, crit=${r.critical}, high=${r.high} [${r.kind}]`);
  lines.push('');
  for (const [kind, rows] of Object.entries(result.groups)) {
    const sum = rows.reduce((s, r) => s + r.fixable, 0);
    lines.push(`${kind}: образов=${rows.length}, fixable=${sum} — ${result.roles[kind]}`);
  }
  lines.push('');
  lines.push('Вывод: это разбор, не автообновление; перед обновлением — бэкап стека, staging/canary и canary-smoke.mjs.');
  return lines.join('\n');
}

function readReport() {
  const args = process.argv.slice(2);
  const fi = args.indexOf('--file');
  if (fi >= 0 && args[fi + 1]) return fs.readFileSync(args[fi + 1], 'utf8');
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST,
    `sudo -n cat ${REPORT}`], { encoding: 'utf8', timeout: 30000 });
  if (r.status !== 0) throw new Error('не прочитать ' + REPORT + ': ssh exit ' + r.status);
  return String(r.stdout || '');
}

if (process.argv[1] && process.argv[1].endsWith('trivy-triage.mjs')) {
  try {
    const report = parseReport(readReport());
    const result = triage(report);
    const args = process.argv.slice(2);
    if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
    else {
      const ti = args.indexOf('--top');
      const top = ti >= 0 && args[ti + 1] ? Number(args[ti + 1]) : 12;
      console.log(render(result, top));
    }
  } catch (e) { console.error('ошибка: ' + (e.message || e)); process.exitCode = 1; }
}
