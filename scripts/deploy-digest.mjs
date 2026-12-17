#!/usr/bin/env node
// Установка/откат host-таймера утреннего дайджеста (05:00 МСК = 02:00 UTC).
// Дайджест выполняется внутри dsh (docker exec), т.к. токен/почта живут там.
// Использование: node scripts/deploy-digest.mjs --status|--apply|--rollback|--test
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'dispatcher-digest-state.json');
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const LIVE_DIR = '/workspace/.cache/dispatcher';
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 120000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}
const SERVICE = `[Unit]
Description=Stratum dispatcher: daily digest 05:00 MSK via dsh (0 AI)
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=/usr/bin/docker exec dsh node /workspace/.cache/dispatcher/dispatcher-digest.mjs
TimeoutStartSec=90
Nice=10
`;
const TIMER = `[Unit]
Description=Stratum dispatcher: daily digest at 05:00 MSK (02:00 UTC)
[Timer]
OnCalendar=*-*-* 02:00:00 UTC
Persistent=true
AccuracySec=1min
[Install]
WantedBy=timers.target
`;
function status() {
  const out = ssh(`set -u
echo "timer=$(systemctl is-active stratum-dispatcher-digest.timer 2>/dev/null)"
echo "service=$(systemctl show -p Result --value stratum-dispatcher-digest.service 2>/dev/null)"
echo "next=$(systemctl show -p NextElapseUSecRealtime --value stratum-dispatcher-digest.timer 2>/dev/null)"
echo "history=$(test -f /srv/stratum/volume/.cache/dispatcher/digest-history.jsonl && echo yes || echo no)"
journalctl -u stratum-dispatcher-digest.service --no-pager -n 2 2>/dev/null | tail -2
`).trim();
  console.log(out);
  return out;
}
function installScript() {
  fs.mkdirSync(path.join(LIVE_DIR, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'dispatcher-digest.mjs'), path.join(LIVE_DIR, 'dispatcher-digest.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'smtp.mjs'), path.join(LIVE_DIR, 'lib', 'smtp.mjs'));
}
function apply() {
  installScript();
  const stamp = `dispatcher-digest-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/root/stratum-opt-backup/${stamp}`;
  console.log(ssh(`set -euo pipefail
umask 077
mkdir -p ${b}
for f in /etc/systemd/system/stratum-dispatcher-digest.service /etc/systemd/system/stratum-dispatcher-digest.timer; do
  [ -f "$f" ] && cp -a "$f" "${b}/$(basename "$f").before" || true
done
cat > /etc/systemd/system/stratum-dispatcher-digest.service <<'EOS'
${SERVICE}EOS
cat > /etc/systemd/system/stratum-dispatcher-digest.timer <<'EOS'
${TIMER}EOS
systemctl daemon-reload
systemctl enable --now stratum-dispatcher-digest.timer
systemctl list-timers stratum-dispatcher-digest.timer --no-pager --no-legend | head -1
echo APPLIED
`).trim().split('\n').slice(-1)[0]);
  const st = status();
  fs.writeFileSync(STATE, JSON.stringify({ stamp, backup: b, at: new Date().toISOString() }, null, 2));
  fs.writeFileSync(path.join(OUT, `dispatcher-digest-${stamp}.json`), JSON.stringify({ stamp, backup: b, at: new Date().toISOString(), status: st }, null, 2));
  if (!/^timer=active/m.test(st)) { console.error('VERIFY FAILED: timer'); process.exit(1); }
}
function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  console.log(ssh(`set -u
systemctl disable --now stratum-dispatcher-digest.timer >/dev/null 2>&1 || true
systemctl stop stratum-dispatcher-digest.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-dispatcher-digest.service /etc/systemd/system/stratum-dispatcher-digest.timer
for f in stratum-dispatcher-digest.service stratum-dispatcher-digest.timer; do
  [ -f "${st.backup}/$f.before" ] && cp -a "${st.backup}/$f.before" "/etc/systemd/system/$f" || true
done
systemctl daemon-reload
echo ROLLED_BACK
`).trim());
}
const mode = process.argv[2] || '--status';
try {
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else if (mode === '--test') {
    console.log(ssh('systemctl start stratum-dispatcher-digest.service; sleep 2; systemctl is-active stratum-dispatcher-digest.service; journalctl -u stratum-dispatcher-digest.service --no-pager -n 5 | tail -5').trim());
  } else { console.error('использование: --status|--apply|--rollback|--test'); process.exit(2); }
} catch (e) { console.error(String(e.message || e).slice(0, 300)); process.exit(1); }
