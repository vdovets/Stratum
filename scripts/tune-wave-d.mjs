#!/usr/bin/env node
/**
 * tune-wave-d.mjs — волна D1 (2026-12-17):
 *   1) NPM: keepalive_requests 10000 через /data/nginx/custom/http_top.conf (reload, без рестарта);
 *   2) персистентность runtime-настроек волн B/C: systemd-таймер stratum-opt-runtime.timer
 *      (каждые 5 минут + при загрузке) применяет 40 лимитов памяти/swap, Valkey maxmemory/policy
 *      и RabbitMQ watermark absolute 600MiB, если контейнеры были пересозданы/перезапущены.
 *
 * Всё с бэкапом, rollback.sh, авто-откатом при ошибке и проверками.
 * Запуск: node scripts/tune-wave-d.mjs --apply|--rollback|--status
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const PORT = '2222';
const STATE_DIR = '/workspace/.tmp/optimization';
const STATE_FILE = join(STATE_DIR, 'wave-d-state.json');
const mode = process.argv[2] || '--status';
mkdirSync(STATE_DIR, { recursive: true });

const UNIT = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
const sizes = {
  tgbridge: ['1536m', '2304m'], stt: ['1536m', '2560m'], 'plane-worker-1': ['768m', '1536m'],
  code: ['768m', '1280m'], counter: ['512m', '1024m'], 'plane-live-1': ['384m', '640m'],
  'plane-beat-worker-1': ['384m', '640m'], search: ['256m', '512m'], 'btc-db': ['768m', '1280m'],
  'plane-plane-mq-1': ['512m', '768m'], npm: ['1g', '1280m'], 'plane-space-1': ['384m', '640m'],
  kuma: ['512m', '768m'], 'plane-plane-db-1': ['768m', '1280m'], 'plane-plane-minio-1': ['512m', '768m'],
  'stratum-mcp': ['256m', '384m'], 'spiral-gateway': ['256m', '384m'], 'tgbridge-test': ['384m', '640m'],
  'btc-dashboard': ['256m', '512m'], 'btc-collector': ['256m', '512m'], 'plane-api-1': ['768m', '1024m'],
  'plane-hook': ['256m', '384m'], 'dsh-laptop-proxy-1': ['256m', '384m'], 'search-mcp': ['256m', '384m'],
  beszel: ['256m', '384m'], dozzle: ['256m', '384m'], ingress: ['256m', '384m'], stub: ['128m', '192m'],
  portainer: ['512m', '768m'], 'plane-web-1': ['384m', '512m'], 'plane-proxy-1': ['256m', '384m'],
  'plane-admin-1': ['384m', '512m'], 'plane-plane-redis-1': ['256m', '384m'], 'x-ui': ['384m', '512m'],
  'spiral-site': ['128m', '192m'], 'beszel-agent': ['128m', '256m'], 'memory-index': ['1g', '1536m'],
  autoheal: ['128m', '192m'], school: ['128m', '192m'], portal: ['128m', '192m'],
};
const parseSize = (s) => { const m = String(s).match(/^(\d+)\s*([bkmg]?)$/i); return Number(m[1]) * UNIT[(m[2] || 'b').toLowerCase()]; };
const limits = Object.fromEntries(Object.entries(sizes).map(([n, [mem, total]]) => [n, { mem: parseSize(mem), total: parseSize(total) }]));
const limitsLines = Object.entries(limits).map(([n, l]) => `${n} ${l.mem} ${l.total}`).join('\n');

function sshRun(script, timeout = 180000) {
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=6', '-p', PORT, HOST, 'sudo -n bash -s'],
    { input: script, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

const measureScript = `
set -u
echo "DATE=$(date -u +%FT%TZ)"
echo "MEM_AVAIL=$(free -m | awk '/^Mem:/{print $7}')"
echo "MEM_USED=$(free -m | awk '/^Mem:/{print $3}')"
echo "SWAP_USED=$(free -m | awk '/^Swap:/{print $3}')"
echo "LOAD=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "RUNNING=$(docker ps -q | wc -l)"
echo "RESTARTING=$(docker ps -q --filter status=restarting | wc -l)"
echo "UNHEALTHY=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "NPM_STARTED=$(docker inspect -f '{{.State.StartedAt}}' npm 2>/dev/null)"
echo "DSH_STARTED=$(docker inspect -f '{{.State.StartedAt}}' dsh 2>/dev/null)"
echo "NPM_KEEPALIVE=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'keepalive_requests [0-9]*'" 2>/dev/null || true)"
echo "TIMER=$(systemctl is-active stratum-opt-runtime.timer 2>/dev/null || true)"
echo "LIMIT_TG=$(docker inspect -f '{{.HostConfig.Memory}}/{{.HostConfig.MemorySwap}}' tgbridge 2>/dev/null || echo n/a)"
echo "VK=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory 2>/dev/null | tail -1)/$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy 2>/dev/null | tail -1)"
echo "MQ=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' | sed 's/^ *//' || true)"
for d in agents.offlinenet.io plane.offlinenet.io searxng.offlinenet.io; do
  printf 'HTTP_%s=%s\\n' "$(echo "$d" | tr '.' '_')" "$(curl -sk --resolve $d:443:127.0.0.1 -o /dev/null -w '%{http_code} %{time_total}' --max-time 8 https://$d/ 2>/dev/null || true)"
done
SSE=$(mktemp)
curl -sk -N --resolve agents.offlinenet.io:443:127.0.0.1 --max-time 5 -o "$SSE" https://agents.offlinenet.io/plugins/events >/dev/null 2>&1 || true
echo "SSE_BYTES=$(wc -c < "$SSE")"
rm -f "$SSE"
`;

const runtimeScript = `#!/bin/bash
# stratum-opt-runtime.sh — персистентность runtime-настроек волн B/C (создано 2026-12-17).
# Запускается systemd-таймером stratum-opt-runtime.timer (при загрузке и каждые 5 минут).
# ВАЖНО: если лимиты будут внесены в compose — убрать соответствующие строки здесь.
set -u
LOG=/var/log/stratum-opt-runtime.log
log() { printf '%s %s\\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG" 2>/dev/null || true; }
LIMITS=$(cat <<'LIMEOF'
${limitsLines}
LIMEOF
)
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  while read -r name mem total; do
    [ -n "$name" ] || continue
    if docker inspect "$name" >/dev/null 2>&1; then
      cm=$(docker inspect -f '{{.HostConfig.Memory}}' "$name" 2>/dev/null || echo ?)
      cs=$(docker inspect -f '{{.HostConfig.MemorySwap}}' "$name" 2>/dev/null || echo ?)
      if [ "$cm" != "$mem" ] || [ "$cs" != "$total" ]; then
        if docker update --memory "$mem" --memory-swap "$total" "$name" >/dev/null 2>&1; then
          log "limit restored: $name -> $mem/$total"
        fi
      fi
    fi
  done <<< "$LIMITS"
  if docker inspect plane-plane-redis-1 >/dev/null 2>&1; then
    vm=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory 2>/dev/null | tail -1)
    vp=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy 2>/dev/null | tail -1)
    if [ "$vm" != "209715200" ]; then docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory 209715200 >/dev/null 2>&1 && log "valkey maxmemory restored"; fi
    if [ "$vp" != "allkeys-lru" ]; then docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory-policy allkeys-lru >/dev/null 2>&1 && log "valkey policy restored"; fi
  fi
  if docker inspect plane-plane-mq-1 >/dev/null 2>&1; then
    line=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' || true)
    case "$line" in
      *0.6291*) ;;
      *) if docker exec plane-plane-mq-1 rabbitmqctl set_vm_memory_high_watermark absolute 600MiB >/dev/null 2>&1; then log "rabbitmq watermark restored"; fi ;;
    esac
  fi
fi
exit 0
`;

function applyScript(stamp) {
  return `
set -euo pipefail
STAMP="${stamp}"
B="/root/stratum-opt-backup/\$STAMP"
mkdir -p "$B"; chmod 700 "$B"
NPM_CUSTOM="/opt/stacks/infra/npm/data/nginx/custom"

# ---------- бэкап ----------
NPM_HTTP_EXISTED=0
if [ -f "$NPM_CUSTOM/http_top.conf" ]; then NPM_HTTP_EXISTED=1; cp -a "$NPM_CUSTOM/http_top.conf" "$B/npm-http_top.conf"; fi
echo "$NPM_HTTP_EXISTED" > "$B/npm-http-existed.txt"
for f in /usr/local/bin/stratum-opt-runtime.sh /etc/systemd/system/stratum-opt-runtime.service /etc/systemd/system/stratum-opt-runtime.timer; do
  if [ -f "$f" ]; then cp -a "$f" "$B/"; echo "existed" > "$B/existed-\$(basename "$f")"; else echo "absent" > "$B/existed-\$(basename "$f")"; fi
done

# ---------- rollback.sh до изменений ----------
cat > "$B/rollback.sh" <<'ROLLBACK'
#!/bin/bash
set -u
B="$(cd "$(dirname "$0")" && pwd)"
echo "[rollback wave-d] npm keepalive_requests..."
NPM_CUSTOM="/opt/stacks/infra/npm/data/nginx/custom"
if [ "$(cat "$B/npm-http-existed.txt" 2>/dev/null)" = "1" ]; then
  cp -a "$B/npm-http_top.conf" "$NPM_CUSTOM/http_top.conf"
else
  rm -f "$NPM_CUSTOM/http_top.conf"
fi
docker exec npm nginx -t >/dev/null 2>&1 && docker exec npm nginx -s reload >/dev/null 2>&1 || true
echo "[rollback wave-d] timer/units..."
systemctl disable --now stratum-opt-runtime.timer >/dev/null 2>&1 || true
if [ "$(cat "$B/existed-stratum-opt-runtime.timer" 2>/dev/null)" = "existed" ] && [ -f "$B/stratum-opt-runtime.timer" ]; then cp -a "$B/stratum-opt-runtime.timer" /etc/systemd/system/stratum-opt-runtime.timer; else rm -f /etc/systemd/system/stratum-opt-runtime.timer; fi
if [ "$(cat "$B/existed-stratum-opt-runtime.service" 2>/dev/null)" = "existed" ] && [ -f "$B/stratum-opt-runtime.service" ]; then cp -a "$B/stratum-opt-runtime.service" /etc/systemd/system/stratum-opt-runtime.service; else rm -f /etc/systemd/system/stratum-opt-runtime.service; fi
if [ "$(cat "$B/existed-stratum-opt-runtime.sh" 2>/dev/null)" = "existed" ] && [ -f "$B/stratum-opt-runtime.sh" ]; then cp -a "$B/stratum-opt-runtime.sh" /usr/local/bin/stratum-opt-runtime.sh; chmod 755 /usr/local/bin/stratum-opt-runtime.sh; else rm -f /usr/local/bin/stratum-opt-runtime.sh; fi
systemctl daemon-reload >/dev/null 2>&1 || true
echo "[rollback wave-d] done (runtime-лимиты и настройки очередей остаются применёнными)"
ROLLBACK
chmod 700 "$B/rollback.sh"
AUTO_DONE=0
on_exit() {
  rc=$?
  if [ "$rc" != 0 ] && [ "$AUTO_DONE" = 0 ]; then
    AUTO_DONE=1
    echo "AUTO_ROLLBACK wave-d: rc=$rc" >&2
    bash "$B/rollback.sh" >&2 || true
  fi
  exit "$rc"
}
trap on_exit EXIT

# ---------- NPM keepalive_requests ----------
printf 'keepalive_requests 10000;\\n' > "$NPM_CUSTOM/http_top.conf"
chmod 644 "$NPM_CUSTOM/http_top.conf"
docker exec npm nginx -t >/tmp/npm-nginx-t-d.out 2>&1
docker exec npm nginx -s reload >/dev/null 2>&1
sleep 1

# ---------- host persistence script + systemd timer ----------
cat > /usr/local/bin/stratum-opt-runtime.sh <<'RUNTIME'
${runtimeScript}
RUNTIME
chmod 755 /usr/local/bin/stratum-opt-runtime.sh
cat > /etc/systemd/system/stratum-opt-runtime.service <<'UNIT'
[Unit]
Description=Stratum: re-apply runtime container limits / Valkey / RabbitMQ settings
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stratum-opt-runtime.sh
UNIT
cat > /etc/systemd/system/stratum-opt-runtime.timer <<'UNIT'
[Unit]
Description=Stratum: periodic persistence of runtime container settings
Requires=stratum-opt-runtime.service

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
AccuracySec=30s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now stratum-opt-runtime.timer >/dev/null 2>&1
systemctl start stratum-opt-runtime.service >/dev/null 2>&1
sleep 1

# ---------- проверки ----------
FAIL=0
check_eq() { if [ "$2" = "$3" ]; then echo "$1=$2"; else echo "FAIL $1: want '$3' got '$2'" >&2; FAIL=1; fi; }
KEEP=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'keepalive_requests [0-9]*'" 2>/dev/null || true)
check_eq npm_keepalive_requests "$KEEP" "keepalive_requests 10000"
docker exec npm nginx -t >/dev/null 2>&1 || { echo "FAIL nginx -t" >&2; FAIL=1; }
check_eq timer "$(systemctl is-active stratum-opt-runtime.timer 2>/dev/null || true)" "active"
check_eq limit_tgbridge "$(docker inspect -f '{{.HostConfig.Memory}}/{{.HostConfig.MemorySwap}}' tgbridge)" "1610612736/2415919104"
check_eq limit_plane_worker "$(docker inspect -f '{{.HostConfig.Memory}}/{{.HostConfig.MemorySwap}}' plane-worker-1)" "805306368/1610612736"
check_eq valkey_maxmemory "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory | tail -1)" "209715200"
check_eq valkey_policy "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy | tail -1)" "allkeys-lru"
MQ=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' | tr -d '\\r')
echo "mq=$MQ"
printf '%s' "$MQ" | grep -Eq '0\\.6291|629\\.1' || { echo "FAIL mq watermark" >&2; FAIL=1; }
for c in npm dsh plane-plane-db-1 plane-plane-redis-1 plane-plane-mq-1; do
  r=$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null || echo false)
  [ "$r" = "true" ] || { echo "FAIL not running: $c" >&2; FAIL=1; }
done
check_eq agents_http "$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 8 https://agents.offlinenet.io/ 2>/dev/null || true)" "401"
check_eq plane_http "$(curl -sk --resolve plane.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 8 https://plane.offlinenet.io/ 2>/dev/null || true)" "200"
[ "$FAIL" = 0 ] || exit 5
echo "ROLLBACK_READY=$B/rollback.sh"
`;
}

function statusScript() { return measureScript; }

if (mode === '--status') {
  const r = sshRun(measureScript);
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  if (existsSync(STATE_FILE)) console.log('last state:', readFileSync(STATE_FILE, 'utf8'));
  process.exit(0);
}
if (mode === '--rollback') {
  if (!existsSync(STATE_FILE)) { console.error('нет state-файла wave-d'); process.exit(2); }
  const st = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const r = sshRun(`set -e; test -x ${st.backupDir}/rollback.sh; bash ${st.backupDir}/rollback.sh; echo ROLLBACK_OK`);
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  console.log('\n=== STATUS AFTER ROLLBACK ===');
  console.log(sshRun(measureScript).out);
  process.exit(r.rc === 0 ? 0 : 1);
}
if (mode !== '--apply') { console.error('usage: --apply|--rollback|--status'); process.exit(2); }

console.log('=== BASELINE ===');
const before = sshRun(measureScript);
console.log(before.out + (before.err ? '\n' + before.err : ''));
const stamp = `wave-d-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`;
console.log(`\n=== APPLY (${stamp}) ===`);
const applied = sshRun(applyScript(stamp));
console.log(applied.out + (applied.err ? '\n[stderr] ' + applied.err : ''));
const backupDir = `/root/stratum-opt-backup/${stamp}`;
if (applied.rc !== 0) { console.error(`APPLY_FAILED rc=${applied.rc}; бэкап ${backupDir}`); process.exit(applied.rc || 2); }
writeFileSync(STATE_FILE, JSON.stringify({ stamp, backupDir, appliedAt: new Date().toISOString() }, null, 2));

console.log('\n=== AFTER ===');
const after = sshRun(measureScript);
console.log(after.out + (after.err ? '\n' + after.err : ''));
const parse = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const b = parse(before.out), a = parse(after.out);
console.log('\n=== COMPARE ===');
for (const k of ['MEM_AVAIL','MEM_USED','SWAP_USED','LOAD','RUNNING','RESTARTING','UNHEALTHY','NPM_KEEPALIVE','TIMER','LIMIT_TG','VK','MQ','HTTP_agents_offlinenet_io','HTTP_plane_offlinenet_io','SSE_BYTES']) {
  console.log(`${k}\n  до:    ${b[k] ?? '?'}\n  после: ${a[k] ?? '?'}`);
}
let restarted = false;
for (const k of ['NPM_STARTED','DSH_STARTED']) if (b[k] !== a[k]) { console.error(`ВНИМАНИЕ: ${k} изменился — контейнер перезапущен!`); restarted = true; }
const report = { stamp, backupDir, appliedAt: new Date().toISOString(), rollback: `${backupDir}/rollback.sh`, before: b, after: a };
writeFileSync(join(STATE_DIR, `wave-d-${stamp}.json`), JSON.stringify(report, null, 2));
if (restarted) process.exit(4);
console.log(`\nOK: волна D1 применена. Отчёт: ${join(STATE_DIR, `wave-d-${stamp}.json`)}`);
console.log(`Точка отката: node scripts/tune-wave-d.mjs --rollback`);
