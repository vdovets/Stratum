#!/usr/bin/env node
// Волна E: сеть (fq), zswap, PSI-безопасные мелкие sysctl, без перезапуска контейнеров.
// Использование: node scripts/tune-wave-e.mjs --status|--apply|--rollback
// Требование: бэкап до запуска (бэкап-точка restic/offsite уже есть), защита: backup → verify → rollback.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'wave-e-state.json');
fs.mkdirSync(OUT, { recursive: true });

function sshRaw(script, timeout = 180000) {
  return execFileSync('ssh', [
    '-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8',
    '-p', '2222', HOST, 'sudo -n bash -s'
  ], { input: script, timeout, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

function sshRetry(script, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return sshRaw(script, 180000); }
    catch (e) { last = e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000); }
  }
  throw last;
}

function parse(text) {
  const o = {};
  for (const line of String(text).split('\n')) {
    const i = line.indexOf('=');
    if (i > 0 && /^[A-Za-z0-9_.-]+$/.test(line.slice(0, i))) o[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  return o;
}

const SYSCTLS = [
  ['vm.page-cluster', '0'],
  ['vm.vfs_cache_pressure', '50'],
  ['vm.dirty_background_ratio', '5'],
  ['vm.dirty_ratio', '15'],
  ['vm.min_free_kbytes', '114688'],
  ['net.ipv4.tcp_slow_start_after_idle', '0'],
  ['net.ipv4.tcp_notsent_lowat', '131072'],
  ['net.ipv4.tcp_mtu_probing', '1']
];

const MEASURE = `
echo "DATE=$(date -u +%FT%TZ)"
MT=$(awk '/MemTotal/{print $2}' /proc/meminfo); MA=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
ST=$(awk '/SwapTotal/{print $2}' /proc/meminfo); SF=$(awk '/SwapFree/{print $2}' /proc/meminfo)
echo "MEM_TOTAL_KB=$MT"
echo "MEM_AVAIL_KB=$MA"
echo "SWAP_TOTAL_KB=$ST"
echo "SWAP_USED_KB=$((ST-SF))"
echo "LOAD=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "STEAL_PCT=$(vmstat 1 3 | tail -1 | awk '{print $17}')"
echo "PSI_CPU_SOME_AVG60=$(awk -F'avg60=' '/^some/{split($2,a," "); print a[1]}' /proc/pressure/cpu)"
echo "PSI_MEM_SOME_AVG60=$(awk -F'avg60=' '/^some/{split($2,a," "); print a[1]}' /proc/pressure/memory)"
echo "PSI_IO_SOME_AVG60=$(awk -F'avg60=' '/^some/{split($2,a," "); print a[1]}' /proc/pressure/io)"
echo "RUNNING=$(docker ps -q | wc -l)"
echo "RESTARTING=$(docker ps -q --filter status=restarting | wc -l)"
echo "UNHEALTHY=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "DSH_STARTED=$(docker inspect -f '{{.State.StartedAt}}' dsh)"
echo "NPM_STARTED=$(docker inspect -f '{{.State.StartedAt}}' npm)"
echo "OLLAMA_STARTED=$(docker inspect -f '{{.State.StartedAt}}' ollama)"
echo "TCP_TOTAL=$(ss -s | awk '/^TCP:/{print $2}')"
echo "QDISC=$(/usr/sbin/tc qdisc show dev enp6s0 | head -1)"
echo "ZSWAP_ENABLED=$(cat /sys/module/zswap/parameters/enabled)"
echo "ZSWAP_COMPRESSOR=$(cat /sys/module/zswap/parameters/compressor)"
echo "ZSWAP_MAX_POOL_PERCENT=$(cat /sys/module/zswap/parameters/max_pool_percent)"
echo "ZSWAP_SHRINKER_ENABLED=$(cat /sys/module/zswap/parameters/shrinker_enabled)"
for k in vm.page-cluster vm.vfs_cache_pressure vm.dirty_background_ratio vm.dirty_ratio vm.min_free_kbytes net.ipv4.tcp_slow_start_after_idle net.ipv4.tcp_notsent_lowat net.ipv4.tcp_mtu_probing; do echo "SYS_$k=$(sysctl -n $k)"; done
echo "HTTP_AGENTS=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://agents.offlinenet.io/ || echo 000)"
echo "HTTP_PLANE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://plane.offlinenet.io/ || echo 000)"
SSE=$(timeout 7 curl -sS -N --max-time 6 -H 'Accept: text/event-stream' https://agents.offlinenet.io/plugins/events 2>/dev/null | wc -c)
echo "SSE_BYTES_6S=$SSE"
`;

function measure() {
  return parse(sshRetry(MEASURE + '\necho MEASURE_DONE\n'));
}

function verifyText(m) {
  const bad = [];
  if (!/^qdisc fq /.test(m.QDISC || '')) bad.push(`qdisc=${m.QDISC}`);
  if (m.ZSWAP_ENABLED !== 'Y') bad.push(`zswap.enabled=${m.ZSWAP_ENABLED}`);
  if (m.ZSWAP_COMPRESSOR !== 'zstd') bad.push(`zswap.compressor=${m.ZSWAP_COMPRESSOR}`);
  if (m.ZSWAP_MAX_POOL_PERCENT !== '20') bad.push(`zswap.max_pool_percent=${m.ZSWAP_MAX_POOL_PERCENT}`);
  for (const [k, want] of SYSCTLS) {
    if (String(m['SYS_' + k]) !== want) bad.push(`${k}=${m['SYS_' + k]} (want ${want})`);
  }
  if (m.RUNNING !== '42') bad.push(`running=${m.RUNNING}`);
  if (m.RESTARTING !== '0') bad.push(`restarting=${m.RESTARTING}`);
  if (m.UNHEALTHY !== '0') bad.push(`unhealthy=${m.UNHEALTHY}`);
  const okHttp = (c) => ['200', '301', '302', '303', '307', '308', '401', '403'].includes(String(c));
  if (!okHttp(m.HTTP_AGENTS)) bad.push(`http_agents=${m.HTTP_AGENTS}`);
  if (!okHttp(m.HTTP_PLANE)) bad.push(`http_plane=${m.HTTP_PLANE}`);
  return bad;
}

function apply(stamp) {
  const b = `/root/stratum-opt-backup/${stamp}`;
  const script = `
set -euo pipefail
B="${b}"
mkdir -p "$B"; chmod 700 "$B"
# 1) Бэкап исходного состояния
: > "$B/sysctl-before.tsv"
for k in vm.page-cluster vm.vfs_cache_pressure vm.dirty_background_ratio vm.dirty_ratio vm.min_free_kbytes net.ipv4.tcp_slow_start_after_idle net.ipv4.tcp_notsent_lowat net.ipv4.tcp_mtu_probing; do
  printf '%s\\t%s\\n' "$k" "$(sysctl -n "$k")" >> "$B/sysctl-before.tsv"
done
for p in enabled compressor max_pool_percent shrinker_enabled; do echo "$p=$(cat /sys/module/zswap/parameters/$p)" >> "$B/zswap-before.txt"; done
/usr/sbin/tc qdisc show dev enp6s0 > "$B/qdisc-before.txt"
cp -a /etc/sysctl.d/99-stratum-tuning.conf "$B/" 2>/dev/null || true

cat > "$B/restore-qdisc.sh" <<'EOS'
#!/bin/bash
set -u
sysctl -w net.core.default_qdisc=fq_codel >/dev/null 2>&1 || true
/usr/sbin/tc qdisc replace dev enp6s0 root mq >/dev/null 2>&1 || true
for p in :1 :2 :3 :4; do /usr/sbin/tc qdisc replace dev enp6s0 parent "$p" fq_codel >/dev/null 2>&1 || true; done
sysctl -w net.core.default_qdisc=fq >/dev/null 2>&1 || true
EOS
chmod +x "$B/restore-qdisc.sh"

cat > "$B/rollback.sh" <<'EOR'
#!/bin/bash
set -u
B="$(cd "$(dirname "$0")" && pwd)"
rm -f /etc/sysctl.d/99-stratum-tuning-extra.conf
while IFS=$(printf '\\t') read -r k v; do
  [ -n "$k" ] || continue
  sysctl -w "$k=$v" >/dev/null 2>&1 || true
done < "$B/sysctl-before.tsv"
# zswap: выключаем, возвращаем старые параметры, возвращаем enabled
echo N > /sys/module/zswap/parameters/enabled 2>/dev/null || true
C=$(sed -n 's/^compressor=//p' "$B/zswap-before.txt"); M=$(sed -n 's/^max_pool_percent=//p' "$B/zswap-before.txt")
S=$(sed -n 's/^shrinker_enabled=//p' "$B/zswap-before.txt"); E=$(sed -n 's/^enabled=//p' "$B/zswap-before.txt")
[ -n "$C" ] && echo "$C" > /sys/module/zswap/parameters/compressor 2>/dev/null || true
[ -n "$M" ] && echo "$M" > /sys/module/zswap/parameters/max_pool_percent 2>/dev/null || true
[ -n "$S" ] && echo "$S" > /sys/module/zswap/parameters/shrinker_enabled 2>/dev/null || true
[ -n "$E" ] && echo "$E" > /sys/module/zswap/parameters/enabled 2>/dev/null || true
systemctl disable --now stratum-zswap.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-zswap.service /usr/local/sbin/stratum-zswap-enable.sh
systemctl disable --now stratum-qdisc-fq.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-qdisc-fq.service
systemctl daemon-reload >/dev/null 2>&1 || true
if [ -f "$B/qdisc-scheduled" ]; then
  systemd-run --on-active=2 --collect --unit=stratum-qdisc-rollback-$RANDOM /bin/bash "$B/restore-qdisc.sh" >/dev/null 2>&1 || true
fi
echo ROLLBACK_DONE
EOR
chmod +x "$B/rollback.sh"

rollback() { /bin/bash "$B/rollback.sh" >/dev/null 2>&1 || true; }
trap 'rc=$?; if [ $rc -ne 0 ]; then echo APPLY_FAILED rc=$rc; rollback; exit $rc; fi' EXIT

# 2) sysctl (файл + runtime)
cat > /etc/sysctl.d/99-stratum-tuning-extra.conf <<'EOS'
vm.page-cluster = 0
vm.vfs_cache_pressure = 50
vm.dirty_background_ratio = 5
vm.dirty_ratio = 15
vm.min_free_kbytes = 114688
net.ipv4.tcp_slow_start_after_idle = 0
net.ipv4.tcp_notsent_lowat = 131072
net.ipv4.tcp_mtu_probing = 1
EOS
sysctl -w vm.page-cluster=0 >/dev/null
sysctl -w vm.vfs_cache_pressure=50 >/dev/null
sysctl -w vm.dirty_background_ratio=5 >/dev/null
sysctl -w vm.dirty_ratio=15 >/dev/null
sysctl -w vm.min_free_kbytes=114688 >/dev/null
sysctl -w net.ipv4.tcp_slow_start_after_idle=0 >/dev/null
sysctl -w net.ipv4.tcp_notsent_lowat=131072 >/dev/null
sysctl -w net.ipv4.tcp_mtu_probing=1 >/dev/null
for kv in vm.page-cluster=0 vm.vfs_cache_pressure=50 vm.dirty_background_ratio=5 vm.dirty_ratio=15 vm.min_free_kbytes=114688 net.ipv4.tcp_slow_start_after_idle=0 net.ipv4.tcp_notsent_lowat=131072 net.ipv4.tcp_mtu_probing=1; do
  k=$(echo "$kv" | cut -d= -f1); v=$(echo "$kv" | cut -d= -f2)
  [ "$(sysctl -n "$k")" = "$v" ] || { echo "SYSCTL_VERIFY_FAIL $k=$(sysctl -n "$k") want=$v"; exit 11; }
done

# 3) zswap: runtime + unit
cat > /usr/local/sbin/stratum-zswap-enable.sh <<'EOS'
#!/bin/sh
echo N > /sys/module/zswap/parameters/enabled 2>/dev/null || true
echo zstd > /sys/module/zswap/parameters/compressor 2>/dev/null || true
echo 20 > /sys/module/zswap/parameters/max_pool_percent 2>/dev/null || true
echo Y > /sys/module/zswap/parameters/shrinker_enabled 2>/dev/null || true
echo Y > /sys/module/zswap/parameters/enabled
EOS
chmod 755 /usr/local/sbin/stratum-zswap-enable.sh
/usr/local/sbin/stratum-zswap-enable.sh
[ "$(cat /sys/module/zswap/parameters/enabled)" = "Y" ] || { echo ZSWAP_NOT_ENABLED; exit 21; }
[ "$(cat /sys/module/zswap/parameters/compressor)" = "zstd" ] || { echo ZSWAP_COMPRESSOR_FAIL; exit 22; }
cat > /etc/systemd/system/stratum-zswap.service <<'EOS'
[Unit]
Description=Stratum: zswap (zstd, pool 20% RAM)
After=sysinit.target local-fs.target
Before=swap.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/stratum-zswap-enable.sh
[Install]
WantedBy=sysinit.target
EOS
systemctl daemon-reload
systemctl enable stratum-zswap.service >/dev/null

# 4) fq qdisc: unit для постоянства, применение — отложенно, чтобы SSH не оборвался на смене qdisc
cat > /etc/systemd/system/stratum-qdisc-fq.service <<'EOS'
[Unit]
Description=Stratum: fq qdisc on enp6s0 for BBR pacing
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/tc qdisc replace dev enp6s0 root fq
[Install]
WantedBy=multi-user.target
EOS
systemctl daemon-reload
systemctl enable stratum-qdisc-fq.service >/dev/null
touch "$B/qdisc-scheduled"
systemd-run --on-active=3 --collect --unit=stratum-qdisc-apply-$$ /usr/sbin/tc qdisc replace dev enp6s0 root fq >/dev/null
trap - EXIT
echo "APPLY_OK B=$B"
`;
  return sshRetry(script, 2);
}

function status() {
  const m = measure();
  const bad = verifyText(m);
  console.log(JSON.stringify({ state: 'status', bad, measure: m }, null, 2));
  return { m, bad };
}

function main() {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') { status(); return; }
  if (mode === '--apply') {
    const stamp = `wave-e-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
    const before = measure();
    const out = apply(stamp);
    console.log(out.trim().split('\n').slice(-1)[0]);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 9000);
    let after;
    let bad;
    for (let i = 0; i < 4; i++) {
      after = measure();
      bad = verifyText(after);
      if (after.DSH_STARTED !== before.DSH_STARTED) bad.push('dsh restarted');
      if (after.NPM_STARTED !== before.NPM_STARTED) bad.push('npm restarted');
      if (after.OLLAMA_STARTED !== before.OLLAMA_STARTED) bad.push('ollama restarted');
      if (bad.length === 0) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000);
    }
    const report = {
      wave: 'e', mode: 'apply', at: new Date().toISOString(), stamp,
      backup: `/root/stratum-opt-backup/${stamp}`,
      changes: {
        qdisc: 'enp6s0 root mq/fq_codel -> root fq (+ stratum-qdisc-fq.service)',
        zswap: 'enabled N/lzo -> Y/zstd, max_pool_percent=20, shrinker=Y (+ stratum-zswap.service)',
        sysctls: Object.fromEntries(SYSCTLS.map(([k, v]) => [k, v])),
        left_unchanged: 'vm.swappiness=10, vm.overcommit_memory=0, rmem/wmem, THP=never, swap содержимое не сбрасывалось'
      },
      before, after, verify_errors: bad, rollback: 'node scripts/tune-wave-e.mjs --rollback'
    };
    if (bad.length) {
      console.error('VERIFY FAILED:', bad.join('; '));
      try { sshRaw(`/bin/bash ${`/root/stratum-opt-backup/${stamp}`}/rollback.sh`, 120000); } catch (e) { console.error('rollback call failed:', e.message); }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8000);
      report.rolled_back = true;
      report.after_rollback = measure();
      fs.writeFileSync(path.join(OUT, `wave-e-${stamp}.json`), JSON.stringify(report, null, 2));
      console.error(JSON.stringify(report, null, 2));
      process.exit(1);
    }
    fs.writeFileSync(STATE, JSON.stringify({ stamp, backup: report.backup, at: report.at }, null, 2));
    fs.writeFileSync(path.join(OUT, `wave-e-${stamp}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ok: true, report: `wave-e-${stamp}.json`, verify_errors: bad, before, after }, null, 2));
    return;
  }
  if (mode === '--rollback') {
    if (!fs.existsSync(STATE)) throw new Error('state not found');
    const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    console.log('rolling back', st.stamp);
    const out = sshRaw(`/bin/bash ${st.backup}/rollback.sh`, 120000);
    console.log(out.trim());
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 9000);
    const after = measure();
    const okQ = /^qdisc mq /.test(after.QDISC || '');
    const okZ = after.ZSWAP_ENABLED === 'N' && after.ZSWAP_COMPRESSOR === 'lzo';
    const okS = [
      ['vm.page-cluster', '3'], ['vm.vfs_cache_pressure', '100'], ['vm.dirty_background_ratio', '10'],
      ['vm.dirty_ratio', '20'], ['vm.min_free_kbytes', '13611'],
      ['net.ipv4.tcp_slow_start_after_idle', '1'], ['net.ipv4.tcp_notsent_lowat', '4294967295'],
      ['net.ipv4.tcp_mtu_probing', '0']
    ].every(([k, v]) => String(after['SYS_' + k]) === v);
    const report = { wave: 'e', mode: 'rollback', at: new Date().toISOString(), stamp: st.stamp, okQ, okZ, okS, after };
    console.log(JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(OUT, `wave-e-rollback-${st.stamp}.json`), JSON.stringify(report, null, 2));
    if (!okQ || !okZ || !okS) process.exit(2);
    return;
  }
  throw new Error('unknown mode: ' + mode);
}

try { main(); } catch (e) { console.error('ERROR:', e.message); if (e.stdout) console.error(e.stdout); if (e.stderr) console.error(e.stderr); process.exit(1); }
