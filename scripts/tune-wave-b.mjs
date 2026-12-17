#!/usr/bin/env node
/**
 * tune-wave-b.mjs — волна B (2026-12-17): лимиты памяти и swap для контейнеров (runtime, cgroup v2).
 *
 * Зачем: 40/42 контейнеров без лимитов; swap хоста занят ~3.9 ГБ, его раздувают
 * «спящие» контейнеры (stt, plane-worker, tgbridge, code, counter и др.). Лимиты
 * не дают одному сервису утянуть RAM/swap хоста. Изменение делается через
 * `docker update` — контейнеры НЕ перезапускаются; откат — скриптом.
 *
 * ВАЖНО: это runtime-лимиты; чтобы они пережили пересоздание контейнера, их нужно
 * позже внести в compose (infra/<стек>/docker-compose.yml) и Portainer — долг.
 * DSH (6g/12g) и Ollama (3g/3g) уже ограничены и не трогаются.
 *
 * Запуск: node scripts/tune-wave-b.mjs --apply|--rollback|--status
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const PORT = '2222';
const STATE_DIR = '/workspace/.tmp/optimization';
const STATE_FILE = join(STATE_DIR, 'wave-b-state.json');
const mode = process.argv[2] || '--status';
mkdirSync(STATE_DIR, { recursive: true });

const UNIT = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
const sizes = {
  tgbridge: ['1536m', '2304m'],
  stt: ['1536m', '2560m'],
  'plane-worker-1': ['768m', '1536m'],
  code: ['768m', '1280m'],
  counter: ['512m', '1024m'],
  'plane-live-1': ['384m', '640m'],
  'plane-beat-worker-1': ['384m', '640m'],
  search: ['256m', '512m'],
  'btc-db': ['768m', '1280m'],
  'plane-plane-mq-1': ['512m', '768m'],
  npm: ['1g', '1280m'],
  'plane-space-1': ['384m', '640m'],
  kuma: ['512m', '768m'],
  'plane-plane-db-1': ['768m', '1280m'],
  'plane-plane-minio-1': ['512m', '768m'],
  'stratum-mcp': ['256m', '384m'],
  'spiral-gateway': ['256m', '384m'],
  'tgbridge-test': ['384m', '640m'],
  'btc-dashboard': ['256m', '512m'],
  'btc-collector': ['256m', '512m'],
  'plane-api-1': ['768m', '1024m'],
  'plane-hook': ['256m', '384m'],
  'dsh-laptop-proxy-1': ['256m', '384m'],
  'search-mcp': ['256m', '384m'],
  beszel: ['256m', '384m'],
  dozzle: ['256m', '384m'],
  ingress: ['256m', '384m'],
  stub: ['128m', '192m'],
  portainer: ['512m', '768m'],
  'plane-web-1': ['384m', '512m'],
  'plane-proxy-1': ['256m', '384m'],
  'plane-admin-1': ['384m', '512m'],
  'plane-plane-redis-1': ['256m', '384m'],
  'x-ui': ['384m', '512m'],
  'spiral-site': ['128m', '192m'],
  'beszel-agent': ['128m', '256m'],
  'memory-index': ['1g', '1536m'],
  autoheal: ['128m', '192m'],
  school: ['128m', '192m'],
  portal: ['128m', '192m'],
};
const parseSize = (s) => {
  const m = String(s).trim().match(/^(\d+(?:\.\d+)?)\s*([bkmg]?)$/i);
  if (!m) throw new Error('bad size ' + s);
  return Math.round(Number(m[1]) * UNIT[(m[2] || 'b').toLowerCase()]);
};
const limits = Object.fromEntries(Object.entries(sizes).map(([n, [mem, total]]) => [n, { mem: parseSize(mem), total: parseSize(total), memS: mem, totalS: total }]));

function sshRun(script, timeout = 180000) {
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=6', '-p', PORT, HOST, 'sudo -n bash -s'],
    { input: script, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

const baselineScript = `
set -u
echo "DATE=$(date -u +%FT%TZ)"
echo "MEM_AVAIL=$(free -m | awk '/^Mem:/{print $7}')"
echo "MEM_USED=$(free -m | awk '/^Mem:/{print $3}')"
echo "SWAP_USED=$(free -m | awk '/^Swap:/{print $3}')"
echo "LOAD=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "RUNNING=$(docker ps -q | wc -l)"
echo "RESTARTING=$(docker ps -q --filter status=restarting | wc -l)"
echo "UNHEALTHY=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "HTTP=$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code} %{time_total}' --max-time 10 https://agents.offlinenet.io/ 2>/dev/null || true)"
SSE=$(mktemp)
curl -sk -N --resolve agents.offlinenet.io:443:127.0.0.1 --max-time 5 -o "$SSE" https://agents.offlinenet.io/plugins/events >/dev/null 2>&1 || true
echo "SSE_BYTES=$(wc -c < "$SSE")"
rm -f "$SSE"
for c in $(docker ps -q); do
  name=$(docker inspect -f '{{.Name}}' $c | sed 's#^/##'); cid=$(docker inspect -f '{{.Id}}' $c)
  mem=$(cat /sys/fs/cgroup/system.slice/docker-\${cid}.scope/memory.current 2>/dev/null || echo 0)
  sw=$(cat /sys/fs/cgroup/system.slice/docker-\${cid}.scope/memory.swap.current 2>/dev/null || echo 0)
  echo "USAGE $name $mem $sw"
done
`;

function buildRollbackLines() {
  return Object.keys(limits).map((n) =>
    `set +e; orig=$(awk -F '\\t' -v n="${n}" '$1==n{print $2" "$3}' "$B/limits-before.tsv"); set -- $orig; om=$1; osw=$2; ` +
    `if [ "$om" = "0" ] || [ -z "$om" ]; then docker update --memory 64g --memory-swap 128g "${n}" >/dev/null 2>&1; ` +
    `else docker update --memory "$om" --memory-swap "$osw" "${n}" >/dev/null 2>&1; fi; `)
    .join('\n');
}

function applyScript(stamp) {
  const applyLines = Object.entries(limits).map(([n, l]) =>
    `docker update --memory ${l.mem} --memory-swap ${l.total} "${n}" >/dev/null`).join('\n');
  const verifyLines = Object.entries(limits).map(([n, l]) =>
    `gm=$(docker inspect -f '{{.HostConfig.Memory}}' "${n}" 2>/dev/null || echo bad); gs=$(docker inspect -f '{{.HostConfig.MemorySwap}}' "${n}" 2>/dev/null || echo bad); ` +
    `[ "$gm" = "${l.mem}" ] && [ "$gs" = "${l.total}" ] || { echo "FAIL limit ${n}: got $gm/$gs want ${l.mem}/${l.total}" >&2; FAIL=1; }`)
    .join('\n');
  return `
set -euo pipefail
STAMP="${stamp}"
B="/root/stratum-opt-backup/\$STAMP"
mkdir -p "$B"; chmod 700 "$B"
: > "$B/limits-before.tsv"
for n in ${Object.keys(limits).map((n) => `"${n}"`).join(' ')}; do
  if docker inspect "$n" >/dev/null 2>&1; then
    m=$(docker inspect -f '{{.HostConfig.Memory}}' "$n"); s=$(docker inspect -f '{{.HostConfig.MemorySwap}}' "$n")
    printf '%s\\t%s\\t%s\\n' "$n" "$m" "$s" >> "$B/limits-before.tsv"
  fi
done
cp -a "$B/limits-before.tsv" "$B/limits-before.tsv.orig" 2>/dev/null || true
cat > "$B/rollback.sh" <<'ROLLBACK'
#!/bin/sh
set -u
B="$(cd "$(dirname "$0")" && pwd)"
while IFS=$(printf '\\t') read -r name mem swap; do
  [ -n "$name" ] || continue
  if [ "$mem" = "0" ] || [ -z "$mem" ]; then
    docker update --memory 64g --memory-swap 128g "$name" >/dev/null 2>&1 || true
  else
    docker update --memory "$mem" --memory-swap "$swap" "$name" >/dev/null 2>&1 || true
  fi
done < "$B/limits-before.tsv"
echo "[rollback wave-b] docker limits restored (original unlimited -> 64g/128g practical unlimited)"
ROLLBACK
chmod 700 "$B/rollback.sh"
AUTO_DONE=0
on_exit() {
  rc=$?
  if [ "$rc" != 0 ] && [ "$AUTO_DONE" = 0 ]; then
    AUTO_DONE=1
    echo "AUTO_ROLLBACK wave-b: rc=$rc" >&2
    sh "$B/rollback.sh" >&2 || true
  fi
  exit "$rc"
}
trap on_exit EXIT

${applyLines}

FAIL=0
${verifyLines}
for n in ${Object.keys(limits).map((n) => `"${n}"`).join(' ')}; do
  run=$(docker inspect -f '{{.State.Running}}' "$n" 2>/dev/null || echo false)
  [ "$run" = "true" ] || { echo "FAIL not running: $n" >&2; FAIL=1; }
done
RESTARTING=$(docker ps -q --filter status=restarting | wc -l)
[ "$RESTARTING" = "0" ] || { echo "FAIL restarting=$RESTARTING" >&2; FAIL=1; }
HTTP=$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 10 https://agents.offlinenet.io/ 2>/dev/null || true)
echo "agents_http=$HTTP"
case "$HTTP" in 200|301|302|303|307|308|401|403) ;; *) echo "FAIL agents_http=$HTTP" >&2; FAIL=1;; esac
[ "$FAIL" = 0 ] || exit 5
echo "ROLLBACK_READY=$B/rollback.sh"
echo "TARGETS=${Object.keys(limits).length}"
`;
}

function statusScript() {
  const lines = Object.entries(limits).map(([n, l]) =>
    `gm=$(docker inspect -f '{{.HostConfig.Memory}}' "${n}" 2>/dev/null || echo ?); gs=$(docker inspect -f '{{.HostConfig.MemorySwap}}' "${n}" 2>/dev/null || echo ?); ` +
    `[ "$gm" = "${l.mem}" ] && [ "$gs" = "${l.total}" ] && st=OK || st=DIFF; echo "${n}|$gm|$gs|$st"`).join('\n');
  return `
echo "=== limits (name|memory bytes|swap bytes|state) ==="
${lines}
echo "=== host ==="
free -m | awk '/^Mem:/{print "MEM avail="$7" used="$3" total="$2} /^Swap:/{print "SWAP used="$3" total="$2}'
cat /proc/loadavg
docker ps -q | wc -l
`;
}

if (mode === '--status') {
  const r = sshRun(statusScript());
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  if (existsSync(STATE_FILE)) console.log('last state:', readFileSync(STATE_FILE, 'utf8'));
  process.exit(0);
}
if (mode === '--rollback') {
  if (!existsSync(STATE_FILE)) { console.error('нет state-файла wave-b'); process.exit(2); }
  const st = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const r = sshRun(`set -e; test -x ${st.backupDir}/rollback.sh; sh ${st.backupDir}/rollback.sh; echo ROLLBACK_OK`);
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  process.exit(r.rc === 0 ? 0 : 1);
}
if (mode !== '--apply') { console.error('usage: --apply|--rollback|--status'); process.exit(2); }

console.log('=== BASELINE ===');
const before = sshRun(baselineScript);
console.log(before.out.split('\n').filter((l) => !l.startsWith('USAGE ')).join('\n'));
const parse = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const usage = {};
for (const l of before.out.split('\n')) {
  if (!l.startsWith('USAGE ')) continue;
  const [, name, mem, sw] = l.split(' ');
  usage[name] = { mem: Number(mem), sw: Number(sw) };
}
// Предохранитель: цель не ниже текущего потребления (RAM и суммарно) с запасом.
const problems = [];
for (const [n, l] of Object.entries(limits)) {
  const u = usage[n];
  if (!u) { problems.push(`${n}: не найден среди running`); continue; }
  const curTotal = u.mem + u.sw;
  if (u.mem > l.mem * 0.85) problems.push(`${n}: mem ${u.mem} > 85% лимита ${l.mem}`);
  if (curTotal > l.total * 0.9) problems.push(`${n}: mem+swap ${curTotal} > 90% лимита ${l.total}`);
}
if (problems.length) {
  console.error('ПРЕДОХРАНИТЕЛЬ: лимиты слишком малы для текущего потребления:\n' + problems.join('\n'));
  process.exit(6);
}
console.log(`проверка предохранителя: все ${Object.keys(limits).length} целей с запасом`);

const stamp = `wave-b-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`;
console.log(`\n=== APPLY (${stamp}) ===`);
const applied = sshRun(applyScript(stamp));
console.log(applied.out + (applied.err ? '\n[stderr] ' + applied.err : ''));
const backupDir = `/root/stratum-opt-backup/${stamp}`;
if (applied.rc !== 0) {
  console.error(`APPLY_FAILED rc=${applied.rc}; бэкап ${backupDir}`);
  process.exit(applied.rc || 2);
}
writeFileSync(STATE_FILE, JSON.stringify({ stamp, backupDir, appliedAt: new Date().toISOString() }, null, 2));

console.log('\n=== AFTER ===');
const after = sshRun(baselineScript);
console.log(after.out.split('\n').filter((l) => !l.startsWith('USAGE ')).join('\n'));
const b = parse(before.out), a = parse(after.out);
console.log('\n=== COMPARE ===');
for (const k of ['MEM_AVAIL','MEM_USED','SWAP_USED','LOAD','RUNNING','RESTARTING','UNHEALTHY','HTTP','SSE_BYTES']) {
  console.log(`${k}\n  до:    ${b[k] ?? '?'}\n  после: ${a[k] ?? '?'}`);
}
const report = { stamp, backupDir, appliedAt: new Date().toISOString(), rollback: `${backupDir}/rollback.sh`, targets: Object.fromEntries(Object.entries(limits).map(([n, l]) => [n, { mem: l.memS, total: l.totalS }])), before: b, after: a };
writeFileSync(join(STATE_DIR, `wave-b-${stamp}.json`), JSON.stringify(report, null, 2));
console.log(`\nOK: волна B применена (runtime-лимиты, ${Object.keys(limits).length} контейнеров, без перезапуска). Отчёт: ${join(STATE_DIR, `wave-b-${stamp}.json`)}`);
console.log(`Точка отката: node scripts/tune-wave-b.mjs --rollback`);
