#!/usr/bin/env node
/**
 * tune-wave-a.mjs — оптимизация «волна A» (2026-12-17): сеть хоста + Nginx Proxy Manager.
 *
 * Безопасный цикл: baseline → бэкап → rollback.sh → изменения → проверки → авто-откат при ошибке.
 *   1) host sysctl: netdev_max_backlog=8192, tcp_max_syn_backlog=4096, tcp_fastopen=3,
 *      ip_local_port_range=10240 65000, tcp_tw_reuse=1, swappiness=10;
 *      BBR+fq (если модули доступны), THP=never (runtime + systemd-юнит);
 *   2) NPM: /opt/stacks/infra/npm/data/nginx/custom/{events.conf,root_top.conf}
 *      (worker_connections 4096; worker_rlimit_nofile 65535) + nginx -t + nginx -s reload;
 *   3) проверки: sysctl, nginx -T, HTTP/SSE через NPM, контейнеры не перезапущены.
 *
 * Запуск:
 *   node scripts/tune-wave-a.mjs --apply     # применить (с авто-откатом при ошибке)
 *   node scripts/tune-wave-a.mjs --rollback  # откатить последнюю волну A
 *   node scripts/tune-wave-a.mjs --status    # текущие значения и последний бэкап
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const PORT = '2222';
const STATE_DIR = '/workspace/.tmp/optimization';
const STATE_FILE = join(STATE_DIR, 'wave-a-state.json');
const mode = process.argv[2] || '--status';
mkdirSync(STATE_DIR, { recursive: true });

function sshRun(script, timeout = 180000) {
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=6', '-p', PORT, HOST, 'sudo -n bash -s'],
    { input: script, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
function check(r, what) {
  console.log(`\n$ ${what}\n${r.out}${r.err ? '\n[stderr] ' + r.err : ''}`);
  if (r.rc !== 0) throw new Error(`${what}: rc=${r.rc}`);
}

const baselineScript = `
set -u
echo "HOST=$(hostname)"
echo "DATE=$(date -u +%FT%TZ)"
echo "SYSCTL_SOMAXCONN=$(sysctl -n net.core.somaxconn)"
echo "SYSCTL_BACKLOG=$(sysctl -n net.core.netdev_max_backlog)"
echo "SYSCTL_SYN=$(sysctl -n net.ipv4.tcp_max_syn_backlog)"
echo "SYSCTL_FASTOPEN=$(sysctl -n net.ipv4.tcp_fastopen)"
echo "SYSCTL_PORTS=$(sysctl -n net.ipv4.ip_local_port_range | tr '\\t' ' ')"
echo "SYSCTL_TWREUSE=$(sysctl -n net.ipv4.tcp_tw_reuse)"
echo "SYSCTL_SWAPPINESS=$(sysctl -n vm.swappiness)"
echo "CC=$(sysctl -n net.ipv4.tcp_congestion_control)"
echo "QDISC=$(sysctl -n net.core.default_qdisc)"
echo "THP=$(cat /sys/kernel/mm/transparent_hugepage/enabled)"
echo "MEM_AVAIL=$(free -m | awk '/^Mem:/{print $7}')"
echo "MEM_USED=$(free -m | awk '/^Mem:/{print $3}')"
echo "SWAP_USED=$(free -m | awk '/^Swap:/{print $3}')"
echo "LOAD=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "TCP=$(ss -s | awk '/^TCP:/{print $0}')"
echo "RUNNING=$(docker ps -q | wc -l)"
echo "RESTARTING=$(docker ps -q --filter status=restarting | wc -l)"
echo "UNHEALTHY=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "DSH_STARTED=$(docker inspect -f '{{.State.StartedAt}}' dsh 2>/dev/null)"
echo "NPM_STARTED=$(docker inspect -f '{{.State.StartedAt}}' npm 2>/dev/null)"
echo "MEM_DSH=$(docker stats --no-stream --format '{{.MemUsage}}' dsh 2>/dev/null | tr -d ' ')"
echo "MEM_NPM=$(docker stats --no-stream --format '{{.MemUsage}}' npm 2>/dev/null | tr -d ' ')"
echo "NPM_WC=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'worker_connections [0-9]*'" 2>/dev/null || true)"
echo "NPM_RLIMIT=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'worker_rlimit_nofile [0-9]*'" 2>/dev/null || true)"
echo "HTTP=$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code} %{time_total}' --max-time 10 https://agents.offlinenet.io/ 2>/dev/null || true)"
SSE=$(mktemp)
curl -sk -N --resolve agents.offlinenet.io:443:127.0.0.1 --max-time 5 -o "$SSE" https://agents.offlinenet.io/plugins/events >/dev/null 2>&1 || true
echo "SSE_BYTES=$(wc -c < "$SSE")"
rm -f "$SSE"
`;

function applyScript(stamp) {
  return `
set -euo pipefail
STAMP="${stamp}"
B="/root/stratum-opt-backup/\$STAMP"
mkdir -p "$B/npm-custom" "$B/sysctl"
chmod 700 "$B" "$B/npm-custom" "$B/sysctl"

# --- бэкап текущих значений sysctl (таб заменяем пробелом, чтобы значение читалось одной строкой) ---
: > "$B/sysctl-before.tsv"
for k in net.core.somaxconn net.core.netdev_max_backlog net.ipv4.tcp_max_syn_backlog net.ipv4.tcp_fastopen net.ipv4.ip_local_port_range net.ipv4.tcp_tw_reuse net.core.default_qdisc net.ipv4.tcp_congestion_control vm.swappiness; do
  v=$(sysctl -n "$k" 2>/dev/null | tr '\\t' ' ' || true)
  printf '%s\\t%s\\n' "$k" "$v" >> "$B/sysctl-before.tsv"
done
cp -a /etc/sysctl.d/90-stratum.conf "$B/sysctl/" 2>/dev/null || true
[ -f /etc/sysctl.d/99-stratum-tuning.conf ] && cp -a /etc/sysctl.d/99-stratum-tuning.conf "$B/sysctl/"
OLD_THP=$(sed -n 's/.*\\[\\(.*\\)\\].*/\\1/p' /sys/kernel/mm/transparent_hugepage/enabled 2>/dev/null || echo madvise)
echo "$OLD_THP" > "$B/thp-before.txt"
THP_UNIT_EXISTED=0
if [ -f /etc/systemd/system/stratum-thp.service ]; then
  THP_UNIT_EXISTED=1
  cp -a /etc/systemd/system/stratum-thp.service "$B/thp-unit.service"
fi
echo "$THP_UNIT_EXISTED" > "$B/thp-unit-existed.txt"

# --- NPM custom: бэкап существующих файлов ---
NPM_CUSTOM="/opt/stacks/infra/npm/data/nginx/custom"
NPM_CUSTOM_EXISTED=0; [ -d "$NPM_CUSTOM" ] && NPM_CUSTOM_EXISTED=1
if [ "$NPM_CUSTOM_EXISTED" = 1 ]; then cp -a "$NPM_CUSTOM/." "$B/npm-custom/" 2>/dev/null || true; fi
echo "$NPM_CUSTOM_EXISTED" > "$B/npm-custom-existed.txt"

# --- rollback.sh: создаётся ДО любых изменений ---
cat > "$B/rollback.sh" <<'ROLLBACK'
#!/bin/sh
# Откат волны A к состоянию до применения. Запуск: sudo sh <этот файл>
set -u
B="$(cd "$(dirname "$0")" && pwd)"
echo "[rollback] sysctl..."
rm -f /etc/sysctl.d/99-stratum-tuning.conf
cp -a "$B/sysctl/90-stratum.conf" /etc/sysctl.d/90-stratum.conf 2>/dev/null || true
if [ -f "$B/sysctl/99-stratum-tuning.conf" ]; then cp -a "$B/sysctl/99-stratum-tuning.conf" /etc/sysctl.d/99-stratum-tuning.conf; fi
while IFS=$(printf '\\t') read -r k v; do
  [ -n "$k" ] || continue
  sysctl -w "$k=$v" >/dev/null 2>&1 || true
done < "$B/sysctl-before.tsv"
echo "[rollback] thp..."
OLD_THP=$(cat "$B/thp-before.txt" 2>/dev/null || echo madvise)
echo "$OLD_THP" > /sys/kernel/mm/transparent_hugepage/enabled 2>/dev/null || true
if [ "$(cat "$B/thp-unit-existed.txt" 2>/dev/null)" = "1" ] && [ -f "$B/thp-unit.service" ]; then
  cp -a "$B/thp-unit.service" /etc/systemd/system/stratum-thp.service
else
  systemctl disable stratum-thp.service >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/stratum-thp.service
  systemctl daemon-reload >/dev/null 2>&1 || true
fi
echo "[rollback] npm custom..."
NPM_CUSTOM="/opt/stacks/infra/npm/data/nginx/custom"
if [ "$(cat "$B/npm-custom-existed.txt" 2>/dev/null)" = "1" ]; then
  cp -a "$B/npm-custom/." "$NPM_CUSTOM" 2>/dev/null || true
else
  rm -f "$NPM_CUSTOM/events.conf" "$NPM_CUSTOM/root_top.conf"
  rmdir "$NPM_CUSTOM" 2>/dev/null || true
fi
docker exec npm nginx -t >/tmp/npm-nginx-t-rollback.out 2>&1 && docker exec npm nginx -s reload >/dev/null 2>&1 || true
echo "[rollback] done"
ROLLBACK
chmod 700 "$B/rollback.sh"
AUTO_ROLLBACK_DONE=0
on_exit() {
  rc=$?
  if [ "$rc" != 0 ] && [ "$AUTO_ROLLBACK_DONE" = 0 ]; then
    AUTO_ROLLBACK_DONE=1
    echo "AUTO_ROLLBACK: rc=$rc, откатываю через $B/rollback.sh" >&2
    sh "$B/rollback.sh" >&2 || true
  fi
  exit "$rc"
}
trap on_exit EXIT

# --- BBR/fq (если модули доступны) ---
BBR_OK=0; FQ_OK=0
if modprobe tcp_bbr 2>/dev/null && grep -qw bbr /proc/sys/net/ipv4/tcp_available_congestion_control; then BBR_OK=1; fi
if modprobe sch_fq 2>/dev/null; then FQ_OK=1; fi
if [ "$FQ_OK" = 0 ]; then
  if sysctl -w net.core.default_qdisc=fq >/dev/null 2>&1; then
    FQ_OK=1
    OLD_Q=$(awk -F '\\t' '$1=="net.core.default_qdisc"{print $2}' "$B/sysctl-before.tsv")
    [ -n "$OLD_Q" ] && sysctl -w "net.core.default_qdisc=$OLD_Q" >/dev/null 2>&1 || true
  fi
fi

# --- sysctl файл + применение ---
{
  echo "# Stratum tuning wave A (2026-12-17): сеть + swappiness; бэкап: $B"
  echo "net.core.somaxconn = 4096"
  echo "net.core.netdev_max_backlog = 8192"
  echo "net.ipv4.tcp_max_syn_backlog = 4096"
  echo "net.ipv4.tcp_fastopen = 3"
  echo "net.ipv4.ip_local_port_range = 10240 65000"
  echo "net.ipv4.tcp_tw_reuse = 1"
  echo "vm.swappiness = 10"
  if [ "$FQ_OK" = 1 ]; then echo "net.core.default_qdisc = fq"; fi
  if [ "$BBR_OK" = 1 ]; then echo "net.ipv4.tcp_congestion_control = bbr"; fi
} > /etc/sysctl.d/99-stratum-tuning.conf
sysctl -w "net.core.somaxconn=4096" >/dev/null
sysctl -w "net.core.netdev_max_backlog=8192" >/dev/null
sysctl -w "net.ipv4.tcp_max_syn_backlog=4096" >/dev/null
sysctl -w "net.ipv4.tcp_fastopen=3" >/dev/null
sysctl -w "net.ipv4.ip_local_port_range=10240 65000" >/dev/null
sysctl -w "net.ipv4.tcp_tw_reuse=1" >/dev/null
sysctl -w "vm.swappiness=10" >/dev/null
if [ "$FQ_OK" = 1 ]; then sysctl -w net.core.default_qdisc=fq >/dev/null; fi
if [ "$BBR_OK" = 1 ]; then sysctl -w net.ipv4.tcp_congestion_control=bbr >/dev/null; fi

# --- THP: runtime + systemd-юнит (persist) ---
if [ "$(sed -n 's/.*\\[\\(.*\\)\\].*/\\1/p' /sys/kernel/mm/transparent_hugepage/enabled)" != "never" ]; then
  echo never > /sys/kernel/mm/transparent_hugepage/enabled 2>/dev/null || true
fi
if [ ! -f /etc/systemd/system/stratum-thp.service ]; then
  cat > /etc/systemd/system/stratum-thp.service <<'UNIT'
[Unit]
Description=Stratum: disable transparent hugepages for DB latency
After=sysinit.target
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'echo never > /sys/kernel/mm/transparent_hugepage/enabled'
RemainAfterExit=yes
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable stratum-thp.service >/dev/null 2>&1 || true
fi
systemctl start stratum-thp.service >/dev/null 2>&1 || true

# --- NPM custom config ---
mkdir -p "$NPM_CUSTOM"
printf 'worker_connections 4096;\\n' > "$NPM_CUSTOM/events.conf"
printf 'worker_rlimit_nofile 65535;\\n' > "$NPM_CUSTOM/root_top.conf"
chmod 644 "$NPM_CUSTOM/events.conf" "$NPM_CUSTOM/root_top.conf"
docker exec npm nginx -t >/tmp/npm-nginx-t.out 2>&1
docker exec npm nginx -s reload >/dev/null 2>&1
sleep 1

# --- проверки ---
FAIL=0
check_eq() { # name actual expected
  if [ "$2" = "$3" ]; then echo "$1=$2"; else echo "FAIL $1: want '$3' got '$2'" >&2; FAIL=1; fi
}
check_eq backlog "$(sysctl -n net.core.netdev_max_backlog)" "8192"
check_eq syn "$(sysctl -n net.ipv4.tcp_max_syn_backlog)" "4096"
check_eq fastopen "$(sysctl -n net.ipv4.tcp_fastopen)" "3"
check_eq twreuse "$(sysctl -n net.ipv4.tcp_tw_reuse)" "1"
check_eq swappiness "$(sysctl -n vm.swappiness)" "10"
check_eq ports "$(sysctl -n net.ipv4.ip_local_port_range | tr '\\t' ' ')" "10240 65000"
WC=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'worker_connections 4096'" 2>/dev/null || true)
check_eq npm_worker_connections "$WC" "worker_connections 4096"
RL=$(docker exec npm sh -c "nginx -T 2>/dev/null | grep -m1 -o 'worker_rlimit_nofile 65535'" 2>/dev/null || true)
check_eq npm_worker_rlimit_nofile "$RL" "worker_rlimit_nofile 65535"
docker exec npm nginx -t >/dev/null 2>&1 || { echo "FAIL npm nginx -t" >&2; FAIL=1; }
HTTP=$(curl -sk --resolve agents.offlinenet.io:443:127.0.0.1 -o /dev/null -w '%{http_code}' --max-time 10 https://agents.offlinenet.io/ 2>/dev/null || true)
echo "agents_http=$HTTP"
case "$HTTP" in 200|301|302|303|307|308|401|403) ;; *) echo "FAIL agents_http=$HTTP" >&2; FAIL=1;; esac
[ "$FAIL" = 0 ] || exit 5

echo "ROLLBACK_READY=$B/rollback.sh"
echo "SYSCTL_FILE=/etc/sysctl.d/99-stratum-tuning.conf"
echo "MOD_BBR=$BBR_OK FQ=$FQ_OK THP=$OLD_THP"
`;
}

function statusScript() {
  return `
for k in net.core.somaxconn net.core.netdev_max_backlog net.ipv4.tcp_max_syn_backlog net.ipv4.tcp_fastopen net.ipv4.ip_local_port_range net.ipv4.tcp_tw_reuse net.core.default_qdisc net.ipv4.tcp_congestion_control vm.swappiness vm.overcommit_memory; do printf '%s=' "$k"; sysctl -n "$k"; done
echo "THP=$(cat /sys/kernel/mm/transparent_hugepage/enabled)"
echo "SYSCTL_FILE=$(test -f /etc/sysctl.d/99-stratum-tuning.conf && echo yes || echo no)"
echo "NPM_FILES=$(ls /opt/stacks/infra/npm/data/nginx/custom 2>/dev/null | tr '\\n' ' ')"
free -m | awk '/^Mem:/{print "MEM avail="$7" used="$3" total="$2} /^Swap:/{print "SWAP used="$3" total="$2}'
cat /proc/loadavg
`;
}

if (mode === '--status') {
  const r = sshRun(statusScript());
  console.log('=== STATUS ===\n' + r.out + (r.err ? '\n' + r.err : ''));
  if (existsSync(STATE_FILE)) console.log('last state:', readFileSync(STATE_FILE, 'utf8'));
  process.exit(0);
}
if (mode === '--rollback') {
  if (!existsSync(STATE_FILE)) { console.error('нет state-файла — нечего откатывать'); process.exit(2); }
  const st = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const r = sshRun(`set -e; test -x ${st.backupDir}/rollback.sh; sh ${st.backupDir}/rollback.sh; echo ROLLBACK_OK`);
  check(r, 'rollback');
  console.log('\n=== STATUS AFTER ROLLBACK ===');
  const s = sshRun(statusScript());
  console.log(s.out);
  process.exit(r.rc === 0 ? 0 : 1);
}
if (mode !== '--apply') { console.error('usage: --apply | --rollback | --status'); process.exit(2); }

console.log('=== BASELINE ===');
const before = sshRun(baselineScript);
console.log(before.out + (before.err ? '\n' + before.err : ''));
const stamp = `wave-a-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`;
console.log(`\n=== APPLY (${stamp}) ===`);
const applied = sshRun(applyScript(stamp));
console.log(applied.out + (applied.err ? '\n[stderr] ' + applied.err : ''));
const backupDir = `/root/stratum-opt-backup/${stamp}`;
if (applied.rc !== 0) {
  console.error(`APPLY_FAILED rc=${applied.rc}; бэкап ${backupDir} (должен быть выполнен авто-откат; проверьте вывод)`);
  process.exit(applied.rc || 2);
}
writeFileSync(STATE_FILE, JSON.stringify({ stamp, backupDir, appliedAt: new Date().toISOString() }, null, 2));

console.log('\n=== AFTER ===');
const after = sshRun(baselineScript);
console.log(after.out + (after.err ? '\n' + after.err : ''));
const parse = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const b = parse(before.out), a = parse(after.out);
console.log('\n=== COMPARE ===');
for (const k of ['SYSCTL_SOMAXCONN','SYSCTL_BACKLOG','SYSCTL_SYN','SYSCTL_FASTOPEN','SYSCTL_PORTS','SYSCTL_TWREUSE','SYSCTL_SWAPPINESS','CC','QDISC','THP','MEM_AVAIL','SWAP_USED','LOAD','TCP','RUNNING','RESTARTING','UNHEALTHY','HTTP','SSE_BYTES','NPM_WC','NPM_RLIMIT']) {
  console.log(`${k}\n  до:    ${b[k] ?? '?'}\n  после: ${a[k] ?? '?'}`);
}
let restarted = false;
for (const k of ['DSH_STARTED','NPM_STARTED']) {
  if (b[k] !== a[k]) { console.error(`ВНИМАНИЕ: ${k} изменился — контейнер пересоздан/перезапущен!`); restarted = true; }
}
const report = { stamp, backupDir, appliedAt: new Date().toISOString(), rollback: `${backupDir}/rollback.sh`, before: b, after: a };
writeFileSync(join(STATE_DIR, `wave-a-${stamp}.json`), JSON.stringify(report, null, 2));
if (restarted) process.exit(4);
console.log(`\nOK: волна A применена. Отчёт: ${join(STATE_DIR, `wave-a-${stamp}.json`)}`);
console.log(`Точка отката: node scripts/tune-wave-a.mjs --rollback  (или sudo sh ${backupDir}/rollback.sh на хосте)`);
