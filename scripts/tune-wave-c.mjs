#!/usr/bin/env node
/**
 * tune-wave-c.mjs — волна C (2026-12-17): БД и очереди Plane/BTC + Valkey + RabbitMQ.
 *
 * Что делает (без перезапуска контейнеров, с бэкапом/rollback/авто-откатом):
 *  1) Plane Postgres: reload-safe ALTER SYSTEM work_mem=8MB, effective_cache_size=1GB,
 *     random_page_cost=1.1, checkpoint_timeout=15min, wal_compression=on + pg_reload_conf();
 *  2) TimescaleDB (btc-db): wal_compression=on, checkpoint_timeout=15min + reload
 *     (work_mem/random_page_cost/shared_buffers уже настроены в образе/конфиге);
 *  3) Valkey (plane-plane-redis): runtime CONFIG SET maxmemory=200mb, policy=allkeys-lru;
 *  4) RabbitMQ (plane-plane-mq): runtime vm_memory_high_watermark absolute 600MiB;
 *  5) проверки: значения в pg_settings / CONFIG GET / rabbit eval, HTTP Plane/DSH/SearXNG,
 *     все контейнеры живы и не перезапущены; при ошибке — авто-откат.
 *
 * ВАЖНО: изменения Postgres/Timescale через ALTER SYSTEM сохраняются в postgresql.auto.conf
 * и переживают рестарт контейнера. Valkey/RabbitMQ меняются runtime (до рестарта контейнера) —
 * персистентность в compose/env — долг.
 *
 * Запуск: node scripts/tune-wave-c.mjs --apply|--rollback|--status
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const PORT = '2222';
const STATE_DIR = '/workspace/.tmp/optimization';
const STATE_FILE = join(STATE_DIR, 'wave-c-state.json');
const mode = process.argv[2] || '--status';
mkdirSync(STATE_DIR, { recursive: true });

function sshRun(script, timeout = 180000) {
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=6', '-p', PORT, HOST, 'sudo -n bash -s'],
    { input: script, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

const PG_PARAMS = ['work_mem', 'effective_cache_size', 'random_page_cost', 'checkpoint_timeout', 'wal_compression'];
const TS_PARAMS = ['wal_compression', 'checkpoint_timeout'];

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
echo "PG_STARTED=$(docker inspect -f '{{.State.StartedAt}}' plane-plane-db-1 2>/dev/null)"
echo "TS_STARTED=$(docker inspect -f '{{.State.StartedAt}}' btc-db 2>/dev/null)"
echo "VK_STARTED=$(docker inspect -f '{{.State.StartedAt}}' plane-plane-redis-1 2>/dev/null)"
echo "MQ_STARTED=$(docker inspect -f '{{.State.StartedAt}}' plane-plane-mq-1 2>/dev/null)"
for d in agents.offlinenet.io plane.offlinenet.io searxng.offlinenet.io; do
  printf 'HTTP_%s=%s\\n' "$(echo "$d" | tr '.' '_')" "$(curl -sk --resolve $d:443:127.0.0.1 -o /dev/null -w '%{http_code} %{time_total}' --max-time 8 https://$d/ 2>/dev/null || true)"
done
docker exec -i plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F "="' <<'EOSQL' | sed 's/^/PG_/'
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('work_mem','effective_cache_size','random_page_cost','checkpoint_timeout','wal_compression') ORDER BY name;
EOSQL
docker exec -i btc-db psql -U crypto -d crypto -At -F "=" <<'EOSQL' | sed 's/^/TS_/'
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('wal_compression','checkpoint_timeout') ORDER BY name;
EOSQL
echo "VK_MAXMEMORY=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory 2>/dev/null | tail -1)"
echo "VK_POLICY=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy 2>/dev/null | tail -1)"
echo "VK_USED=$(docker exec plane-plane-redis-1 valkey-cli INFO memory 2>/dev/null | awk -F: '/^used_memory_human:/{print $2}' | tr -d '\\r')"
echo "MQ_WM=$(docker exec plane-plane-mq-1 rabbitmqctl eval 'application:get_env(rabbit, vm_memory_high_watermark).' 2>/dev/null | tr -d '\\r')"
echo "MQ_LIMIT=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' | sed 's/^ *//' | tr -d '\\r')"
`;

const applyScript = (stamp) => `
set -euo pipefail
STAMP="${stamp}"
B="/root/stratum-opt-backup/\$STAMP"
mkdir -p "$B"; chmod 700 "$B"

# ---------- БЭКАП текущих значений ----------
docker exec -i plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F "="' <<'EOSQL' > "$B/plane-pg-before.txt"
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('work_mem','effective_cache_size','random_page_cost','checkpoint_timeout','wal_compression') ORDER BY name;
EOSQL
docker exec -i btc-db psql -U crypto -d crypto -At -F "=" <<'EOSQL' > "$B/timescale-before.txt"
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('wal_compression','checkpoint_timeout') ORDER BY name;
EOSQL
{
  printf 'maxmemory=%s\\n' "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory | tail -1)"
  printf 'maxmemory-policy=%s\\n' "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy | tail -1)"
} > "$B/valkey-before.txt"
OLD_WM=$(docker exec plane-plane-mq-1 rabbitmqctl eval 'application:get_env(rabbit, vm_memory_high_watermark).' 2>/dev/null | tr -d '\\r\\n' | sed -n 's/.*{ok,\\([^}]*\\)}.*/\\1/p')
if [ -z "$OLD_WM" ]; then OLD_WM="0.4"; fi
# если старый формат {relative,0.4} — берём число
case "$OLD_WM" in *,*) OLD_WM=$(printf '%s' "$OLD_WM" | sed 's/.*,//') ;; esac
echo "$OLD_WM" > "$B/rabbit-before.txt"
echo "OLD_WM=$OLD_WM"

# ---------- rollback.sh создаётся ДО изменений ----------
cat > "$B/rollback.sh" <<'ROLLBACK'
#!/bin/bash
set -u
B="$(cd "$(dirname "$0")" && pwd)"
echo "[rollback wave-c] plane postgres..."
{
  while IFS='=' read -r k v; do
    [ -n "$k" ] || continue
    printf "ALTER SYSTEM SET %s = '%s';\\n" "$k" "$v"
  done < "$B/plane-pg-before.txt"
  echo "SELECT pg_reload_conf();"
} | docker exec -i plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q' >/dev/null 2>&1 || echo "WARN plane pg rollback failed"
echo "[rollback wave-c] timescale..."
{
  while IFS='=' read -r k v; do
    [ -n "$k" ] || continue
    printf "ALTER SYSTEM SET %s = '%s';\\n" "$k" "$v"
  done < "$B/timescale-before.txt"
  echo "SELECT pg_reload_conf();"
} | docker exec -i btc-db psql -U crypto -d crypto -v ON_ERROR_STOP=1 -q >/dev/null 2>&1 || echo "WARN timescale rollback failed"
echo "[rollback wave-c] valkey..."
while IFS='=' read -r k v; do
  [ -n "$k" ] || continue
  docker exec plane-plane-redis-1 valkey-cli CONFIG SET "$k" "$v" >/dev/null 2>&1 || echo "WARN valkey rollback $k"
done < "$B/valkey-before.txt"
echo "[rollback wave-c] rabbitmq..."
docker exec plane-plane-mq-1 rabbitmqctl set_vm_memory_high_watermark "$(cat "$B/rabbit-before.txt")" >/dev/null 2>&1 || echo "WARN rabbit rollback"
echo "[rollback wave-c] done"
ROLLBACK
chmod 700 "$B/rollback.sh"
AUTO_DONE=0
on_exit() {
  rc=$?
  if [ "$rc" != 0 ] && [ "$AUTO_DONE" = 0 ]; then
    AUTO_DONE=1
    echo "AUTO_ROLLBACK wave-c: rc=$rc" >&2
    bash "$B/rollback.sh" >&2 || true
  fi
  exit "$rc"
}
trap on_exit EXIT

# ---------- ПРИМЕНЕНИЕ ----------
echo "[apply] plane postgres..."
docker exec -i plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q' <<'EOSQL'
ALTER SYSTEM SET work_mem = '8MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
ALTER SYSTEM SET random_page_cost = '1.1';
ALTER SYSTEM SET checkpoint_timeout = '15min';
ALTER SYSTEM SET wal_compression = 'on';
SELECT pg_reload_conf();
EOSQL
echo "[apply] timescale..."
docker exec -i btc-db psql -U crypto -d crypto -v ON_ERROR_STOP=1 -q <<'EOSQL'
ALTER SYSTEM SET wal_compression = 'on';
ALTER SYSTEM SET checkpoint_timeout = '15min';
SELECT pg_reload_conf();
EOSQL
echo "[apply] valkey..."
docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory 209715200 >/dev/null
docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory-policy allkeys-lru >/dev/null
echo "[apply] rabbitmq..."
docker exec plane-plane-mq-1 rabbitmqctl set_vm_memory_high_watermark absolute 600MiB >/dev/null
sleep 1

# ---------- ПРОВЕРКИ ----------
FAIL=0
check_eq() { if [ "$2" = "$3" ]; then echo "$1=$2"; else echo "FAIL $1: want '$3' got '$2'" >&2; FAIL=1; fi; }
PG=$(docker exec -i plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F "="' <<'EOSQL'
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('work_mem','effective_cache_size','random_page_cost','checkpoint_timeout','wal_compression') ORDER BY name;
EOSQL
)
val(){ printf '%s\\n' "$1" | awk -F= -v k="$2" '$1==k{print $2; exit}'; }
check_eq pg_work_mem "$(val "$PG" work_mem)" "8MB"
check_eq pg_effective_cache_size "$(val "$PG" effective_cache_size)" "1GB"
check_eq pg_random_page_cost "$(val "$PG" random_page_cost)" "1.1"
check_eq pg_checkpoint_timeout "$(val "$PG" checkpoint_timeout)" "15min"
check_eq pg_wal_compression "$(val "$PG" wal_compression)" "pglz"
TS=$(docker exec -i btc-db psql -U crypto -d crypto -At -F "=" <<'EOSQL'
SELECT name || '=' || current_setting(name) FROM pg_settings WHERE name IN ('wal_compression','checkpoint_timeout') ORDER BY name;
EOSQL
)
check_eq ts_wal_compression "$(val "$TS" wal_compression)" "pglz"
check_eq ts_checkpoint_timeout "$(val "$TS" checkpoint_timeout)" "15min"
check_eq valkey_maxmemory "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory | tail -1)" "209715200"
check_eq valkey_policy "$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy | tail -1)" "allkeys-lru"
MQL=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' | tr -d '\\r')
echo "mq_limit=$MQL"
printf '%s' "$MQL" | grep -Eq '0\\.6291|629\\.1' || { echo "FAIL mq watermark (want absolute 600MiB ~= 0.6291 gb): $MQL" >&2; FAIL=1; }
for c in plane-plane-db-1 btc-db plane-plane-redis-1 plane-plane-mq-1; do
  r=$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null || echo false)
  [ "$r" = "true" ] || { echo "FAIL not running: $c" >&2; FAIL=1; }
done
check_eq plane_http "$(curl -sk --resolve plane.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 8 https://plane.offlinenet.io/ 2>/dev/null || true)" "200"
check_eq agents_http "$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 8 https://agents.offlinenet.io/ 2>/dev/null || true)" "401"
[ "$FAIL" = 0 ] || exit 5
echo "ROLLBACK_READY=$B/rollback.sh"
`;

function statusScript() {
  return measureScript;
}

if (mode === '--status') {
  const r = sshRun(measureScript);
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  if (existsSync(STATE_FILE)) console.log('last state:', readFileSync(STATE_FILE, 'utf8'));
  process.exit(0);
}
if (mode === '--rollback') {
  if (!existsSync(STATE_FILE)) { console.error('нет state-файла wave-c'); process.exit(2); }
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
// Проверка, что контейнеры БД/очередей на месте
if (!/VK_MAXMEMORY=/.test(before.out)) { console.error('не удалось снять baseline'); process.exit(2); }

const stamp = `wave-c-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`;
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
const after = sshRun(measureScript);
console.log(after.out + (after.err ? '\n' + after.err : ''));
const parse = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const b = parse(before.out), a = parse(after.out);
console.log('\n=== COMPARE ===');
for (const k of ['MEM_AVAIL','MEM_USED','SWAP_USED','LOAD','RUNNING','RESTARTING','UNHEALTHY','PG_work_mem','PG_effective_cache_size','PG_random_page_cost','PG_checkpoint_timeout','PG_wal_compression','TS_wal_compression','TS_checkpoint_timeout','VK_MAXMEMORY','VK_POLICY','VK_USED','MQ_WM','MQ_LIMIT','HTTP_agents_offlinenet_io','HTTP_plane_offlinenet_io','HTTP_searxng_offlinenet_io']) {
  console.log(`${k}\n  до:    ${b[k] ?? '?'}\n  после: ${a[k] ?? '?'}`);
}
let restarted = false;
for (const k of ['PG_STARTED','TS_STARTED','VK_STARTED','MQ_STARTED']) {
  if (b[k] !== a[k]) { console.error(`ВНИМАНИЕ: ${k} изменился — контейнер перезапущен!`); restarted = true; }
}
const report = { stamp, backupDir, appliedAt: new Date().toISOString(), rollback: `${backupDir}/rollback.sh`, before: b, after: a };
writeFileSync(join(STATE_DIR, `wave-c-${stamp}.json`), JSON.stringify(report, null, 2));
if (restarted) process.exit(4);
console.log(`\nOK: волна C применена. Отчёт: ${join(STATE_DIR, `wave-c-${stamp}.json`)}`);
console.log(`Точка отката: node scripts/tune-wave-c.mjs --rollback  (или sudo bash ${backupDir}/rollback.sh на хосте)`);
