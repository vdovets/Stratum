#!/usr/bin/env node
// Guarded сброс/очистка swap (0 ИИ, только по команде; НЕ автоматический таймер).
// Зачем: swapoff/swapon безопасен только при запасе RAM и отсутствии давления.
// Защита: prechecks (MemAvailable >= swap_used + 1.5 ГиБ, PSI MEM some avg60 <= 5)
// → swapoff -a → swapon -a → проверка; при сбое swap снова включается (swapon -a).
// Использование:
//   node scripts/swap-reset.mjs --status            # только факты и оценка
//   node scripts/swap-reset.mjs --apply [--force] [--min-swap-mb N]
//     по умолчанию сбрасывает, только если занято >= 1024 МБ и проверки прошли;
//     --force снимает порог "не менее 1024 МБ", но НЕ отключает проверки безопасности.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'swap-reset-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 240000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

const MEASURE = `
MT=$(awk '/MemTotal/{print $2}' /proc/meminfo); MA=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
ST=$(awk '/SwapTotal/{print $2}' /proc/meminfo); SF=$(awk '/SwapFree/{print $2}' /proc/meminfo)
echo "MEM_TOTAL_KB=$MT"
echo "MEM_AVAIL_KB=$MA"
echo "SWAP_TOTAL_KB=$ST"
echo "SWAP_USED_KB=$((ST-SF))"
echo "PSI_MEM_SOME_AVG60=$(awk -F'avg60=' '/^some/{split($2,a," "); print a[1]}' /proc/pressure/memory)"
echo "PSI_MEM_SOME_AVG10=$(awk -F'avg10=' '/^some/{split($2,a," "); print a[1]}' /proc/pressure/memory)"
echo "SWAP_DEVICES=$(swapon --show --noheadings --bytes --output=NAME,TYPE,SIZE,USED,PRIO 2>/dev/null | tr '\\n' ';')"
echo "RUNNING=$(docker ps -q | wc -l)"
`;

function parse(text) {
  const o = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0 && /^[A-Z0-9_]+$/.test(line.slice(0, i))) o[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  return o;
}
function measure() { return parse(ssh(MEASURE)); }
function mb(kb) { return (Number(kb || 0) / 1024); }
function summarize(m) {
  const used = mb(m.SWAP_USED_KB), total = mb(m.SWAP_TOTAL_KB), avail = mb(m.MEM_AVAIL_KB);
  return {
    mem_available_mib: Math.round(avail), swap_total_mib: Math.round(total), swap_used_mib: Math.round(used),
    swap_used_pct: total ? Math.round((used * 100 / total) * 10) / 10 : null,
    psi_mem_some_avg60: Number(m.PSI_MEM_SOME_AVG60 || 0), psi_mem_some_avg10: Number(m.PSI_MEM_SOME_AVG10 || 0),
    swap_devices: m.SWAP_DEVICES || '', running: Number(m.RUNNING || 0),
  };
}
function decide(m, opts) {
  const s = summarize(m);
  const needMiB = s.swap_used_mib + 1536;
  const reasons = [];
  if (s.swap_used_mib < opts.minSwapMb && !opts.force) reasons.push(`swap занят ${s.swap_used_mib} МиБ < порога ${opts.minSwapMb} МиБ (--force снимает порог)`);
  if (s.mem_available_mib < needMiB) reasons.push(`MemAvailable ${s.mem_available_mib} МиБ < swap_used+1536=${Math.round(needMiB)} МиБ`);
  if (s.psi_mem_some_avg60 > 5) reasons.push(`MEM PSI some avg60=${s.psi_mem_some_avg60}% > 5%`);
  if (s.swap_total_mib <= 0) reasons.push('swap не настроен');
  return { ok: reasons.length === 0, reasons, summary: s, needMiB: Math.round(needMiB) };
}

function apply(opts) {
  const beforeRaw = measure();
  const before = summarize(beforeRaw);
  const d = decide(beforeRaw, opts);
  if (!d.ok) {
    console.log(JSON.stringify({ action: 'skip', reasons: d.reasons, before }, null, 2));
    return 0;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
  const script = `set -u
swapoff -a
rc=$?
if [ $rc -ne 0 ]; then
  swapon -a >/dev/null 2>&1 || true
  echo "SWAPOFF_FAILED rc=$rc"
  exit 10
fi
swapon -a
rc2=$?
sleep 1
${MEASURE}
echo "SWAPON_RC=$rc2"
`;
  let out;
  let rc = 0;
  try { out = ssh(script, 300000); }
  catch (e) {
    rc = 1;
    out = String(e.stdout || '') + '\n' + String(e.stderr || '');
    try { ssh('swapon -a >/dev/null 2>&1 || true'); } catch { /* ignore */ }
  }
  const after = summarize(parse(out));
  const ok = rc === 0 && /SWAPON_RC=0/.test(out) && after.swap_used_mib < before.swap_used_mib && after.swap_total_mib >= before.swap_total_mib - 1;
  const report = { mode: 'apply', at: new Date().toISOString(), stamp, before, after, ok, output: out.split('\n').filter((l) => /SWAP|SWAPON|FAILED/.test(l)).join('\n'), rollback: 'при сбое скрипт сам делает swapon -a; повторно — swapon -a' };
  fs.writeFileSync(path.join(OUT, `swap-reset-${stamp}.json`), JSON.stringify(report, null, 2));
  fs.writeFileSync(STATE, JSON.stringify({ stamp, at: report.at, ok }, null, 2));
  console.log(JSON.stringify(report, null, 2));
  return ok ? 0 : 2;
}

const mode = process.argv[2] || '--status';
const force = process.argv.includes('--force');
let minSwapMb = 1024;
const mi = process.argv.indexOf('--min-swap-mb');
if (mi >= 0 && process.argv[mi + 1]) minSwapMb = Number(process.argv[mi + 1]);
try {
  if (mode === '--status') {
    const m = measure();
    console.log(JSON.stringify({ action: 'status', decision: decide(m, { force: false, minSwapMb }), summary: summarize(m) }, null, 2));
  } else if (mode === '--apply') {
    process.exitCode = apply({ force, minSwapMb });
  } else throw new Error('usage: --status | --apply [--force] [--min-swap-mb N]');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 500)); process.exit(1); }
