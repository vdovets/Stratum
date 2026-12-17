#!/usr/bin/env node
// Автоматический ежемесячный полный apt-upgrade хоста (0 ИИ):
// скрипт host-patch-upgrade.sh + systemd service/timer (первое воскресенье 04:30,
// Persistent, без авто-перезагрузки; reboot_required показывает админ-страница/алерт).
// Использование: node scripts/deploy-host-patches.mjs --status|--apply|--rollback
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'host-patches-state.json');
fs.mkdirSync(OUT, { recursive: true });

const UNIT_SERVICE = `[Unit]
Description=Stratum host patches: apt update/upgrade with backup (0 AI)
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/bin/stratum-host-patch-upgrade.sh --apply
Nice=10
TimeoutStartSec=2400
`;
const UNIT_TIMER = `[Unit]
Description=Stratum host patches: monthly full upgrade (first Sunday 04:30 local)
[Timer]
OnCalendar=Sun *-*-01..07 04:30:00
Persistent=true
RandomizedDelaySec=300
[Install]
WantedBy=timers.target
`;

function ssh(script, timeout = 120000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

function status() {
  const out = ssh(`set -u
echo "timer_active=$(systemctl is-active stratum-host-patches.timer 2>/dev/null)"
echo "timer_enabled=$(systemctl is-enabled stratum-host-patches.timer 2>/dev/null)"
echo "service_result=$(systemctl show -p Result --value stratum-host-patches.service 2>/dev/null)"
echo "script=$(test -x /usr/local/bin/stratum-host-patch-upgrade.sh && echo yes || echo no)"
if [ -x /usr/local/bin/stratum-host-patch-upgrade.sh ]; then /usr/local/bin/stratum-host-patch-upgrade.sh --status; fi
`).trim();
  console.log(out);
  return out;
}

function apply() {
  const body = fs.readFileSync(path.join(REPO_ROOT, 'scripts/host-patch-upgrade.sh'), 'utf8');
  const b64 = Buffer.from(body, 'utf8').toString('base64');
  const stamp = `host-patches-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/root/stratum-opt-backup/${stamp}`;
  const script = `set -euo pipefail
umask 077
mkdir -p ${b}
for f in /usr/local/bin/stratum-host-patch-upgrade.sh /etc/systemd/system/stratum-host-patches.service /etc/systemd/system/stratum-host-patches.timer; do
  [ -f "$f" ] && cp -a "$f" "${b}/$(basename "$f").before" || true
done
base64 -d > /usr/local/bin/stratum-host-patch-upgrade.sh <<'B64'
${b64}
B64
chmod 755 /usr/local/bin/stratum-host-patch-upgrade.sh
bash -n /usr/local/bin/stratum-host-patch-upgrade.sh
cat > /etc/systemd/system/stratum-host-patches.service <<'EOS'
${UNIT_SERVICE}EOS
cat > /etc/systemd/system/stratum-host-patches.timer <<'EOS'
${UNIT_TIMER}EOS
systemctl daemon-reload
systemctl enable --now stratum-host-patches.timer
systemctl start stratum-dispatcher-collect.service || true
echo APPLIED
`;
  console.log(ssh(script, 180000).trim().split('\n').slice(-1)[0]);
  const st = status();
  const state = { stamp, backup: b, at: new Date().toISOString() };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  fs.writeFileSync(path.join(OUT, `host-patches-${stamp}.json`), JSON.stringify({ ...state, status: st }, null, 2));
  if (!/^timer_active=active/m.test(st) || !/^timer_enabled=enabled/m.test(st) || !/^script=yes/m.test(st)) {
    console.error('VERIFY FAILED');
    process.exit(1);
  }
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const out = ssh(`set -u
systemctl disable --now stratum-host-patches.timer >/dev/null 2>&1 || true
systemctl stop stratum-host-patches.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-host-patches.service /etc/systemd/system/stratum-host-patches.timer
systemctl daemon-reload
for f in stratum-host-patch-upgrade.sh stratum-host-patches.service stratum-host-patches.timer; do
  [ -f "${st.backup}/$f.before" ] && cp -a "${st.backup}/$f.before" "$( [ "$f" = stratum-host-patch-upgrade.sh ] && echo /usr/local/bin/$f || echo /etc/systemd/system/$f )" || true
done
echo ROLLED_BACK
`);
  console.log(out.trim());
  fs.writeFileSync(path.join(OUT, `host-patches-rollback-${st.stamp}.json`), JSON.stringify({ ...st, mode: 'rollback', at: new Date().toISOString() }, null, 2));
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else throw new Error('usage: --status|--apply|--rollback');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 800)); process.exit(1); }
