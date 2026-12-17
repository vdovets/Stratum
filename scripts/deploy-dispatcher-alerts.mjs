#!/usr/bin/env node
// Установка/откат host-таймера Telegram-алертов диспетчерской.
// Скрипт выполняется внутри dsh (docker exec), т.к. токен бота живёт только там.
// Использование: node scripts/deploy-dispatcher-alerts.mjs --status|--apply|--rollback|--test
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'dispatcher-alerts-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 120000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

const SERVICE = `[Unit]
Description=Stratum dispatcher: send new alerts to Telegram via dsh (0 AI)
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=/usr/bin/docker exec dsh node /workspace/scripts/dispatcher-alert-tg.mjs
TimeoutStartSec=40
Nice=10
`;
const TIMER = `[Unit]
Description=Stratum dispatcher: Telegram alerts every 2 minutes
[Timer]
OnBootSec=120
OnUnitActiveSec=120
AccuracySec=10s
[Install]
WantedBy=timers.target
`;

function status() {
  const out = ssh(`set -u
echo "timer=$(systemctl is-active stratum-dispatcher-alert.timer 2>/dev/null)"
echo "service=$(systemctl show -p Result --value stratum-dispatcher-alert.service 2>/dev/null)"
echo "last_log=$(journalctl -u stratum-dispatcher-alert.service --no-pager -n 2 2>/dev/null | tail -1)"
echo "status_cache=$(test -f /srv/stratum/volume/.cache/dispatcher/status.json && echo yes || echo no)"
echo "alert_state=$(test -f /srv/stratum/volume/.cache/dispatcher/alert-state.json && echo yes || echo no)"
if [ -f /srv/stratum/volume/.cache/dispatcher/alert-state.json ]; then sed -n '1,40p' /srv/stratum/volume/.cache/dispatcher/alert-state.json; fi
`).trim();
  console.log(out);
  return out;
}

function apply() {
  const stamp = `dispatcher-alerts-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/root/stratum-opt-backup/${stamp}`;
  const script = `set -euo pipefail
umask 077
mkdir -p ${b}
for f in /etc/systemd/system/stratum-dispatcher-alert.service /etc/systemd/system/stratum-dispatcher-alert.timer; do
  [ -f "$f" ] && cp -a "$f" "${b}/$(basename "$f").before" || true
done
cat > /etc/systemd/system/stratum-dispatcher-alert.service <<'EOS'
${SERVICE}EOS
cat > /etc/systemd/system/stratum-dispatcher-alert.timer <<'EOS'
${TIMER}EOS
systemctl daemon-reload
systemctl enable --now stratum-dispatcher-alert.timer
systemctl start stratum-dispatcher-alert.service
echo APPLIED
`;
  console.log(ssh(script).trim().split('\n').slice(-1)[0]);
  const st = status();
  fs.writeFileSync(STATE, JSON.stringify({ stamp, backup: b, at: new Date().toISOString() }, null, 2));
  fs.writeFileSync(path.join(OUT, `dispatcher-alerts-${stamp}.json`), JSON.stringify({ stamp, backup: b, at: new Date().toISOString(), status: st }, null, 2));
  if (!/^timer=active/m.test(st)) { console.error('VERIFY FAILED: timer'); process.exit(1); }
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const out = ssh(`set -u
systemctl disable --now stratum-dispatcher-alert.timer >/dev/null 2>&1 || true
systemctl stop stratum-dispatcher-alert.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-dispatcher-alert.service /etc/systemd/system/stratum-dispatcher-alert.timer
for f in stratum-dispatcher-alert.service stratum-dispatcher-alert.timer; do
  [ -f "${st.backup}/$f.before" ] && cp -a "${st.backup}/$f.before" "/etc/systemd/system/$f" || true
done
systemctl daemon-reload
echo ROLLED_BACK
`);
  console.log(out.trim());
  fs.writeFileSync(path.join(OUT, `dispatcher-alerts-rollback-${st.stamp}.json`), JSON.stringify({ ...st, mode: 'rollback', at: new Date().toISOString() }, null, 2));
}

function test() {
  const out = ssh(`/usr/bin/docker exec dsh node /workspace/scripts/dispatcher-alert-tg.mjs --test`);
  console.log(out.trim());
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else if (mode === '--test') test();
  else throw new Error('usage: --status|--apply|--rollback|--test');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 600)); process.exit(1); }
