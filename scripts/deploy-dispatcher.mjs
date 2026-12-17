#!/usr/bin/env node
// Установка/откат host-сборщика диспетчерской (0 ИИ): скрипт + systemd timer 60 с.
// Использование: node scripts/deploy-dispatcher.mjs --status|--apply|--rollback
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'dispatcher-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 120000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

const UNIT_SERVICE = `[Unit]
Description=Stratum dispatcher: collect metrics/logs counters to status.json (0 AI)
After=docker.service stratum-opt-runtime.timer
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /usr/local/bin/stratum-dispatcher-collect.py
Nice=10
TimeoutStartSec=50
`;

const UNIT_TIMER = `[Unit]
Description=Stratum dispatcher: collect every 60 seconds
[Timer]
OnBootSec=30
OnUnitActiveSec=60
AccuracySec=5s
[Install]
WantedBy=timers.target
`;

function status() {
  const out = ssh(`set -u
echo "timer=$(systemctl is-active stratum-dispatcher-collect.timer 2>/dev/null)"
echo "service=$(systemctl show -p Result --value stratum-dispatcher-collect.service 2>/dev/null)"
if [ -f /var/lib/stratum/dispatcher/status.json ]; then
  python3 - <<'PY'
import json
d=json.load(open('/var/lib/stratum/dispatcher/status.json'))
print('status_ts=%s' % d.get('ts'))
print('running=%s restarting=%s unhealthy=%s' % (d['containers']['running'], d['containers']['restarting'], d['containers']['unhealthy']))
print('swap_used=%s swap_total=%s swap_pct=%s' % (d['swap']['used'], d['swap']['total'], d['swap']['used_pct']))
print('zswap=%s/%s' % (d['swap']['zswap']['params'].get('enabled'), d['swap']['zswap']['params'].get('compressor')))
print('qdisc=%s bbr=%s' % (d['net']['qdisc'], d['net']['bbr']))
print('alerts=%s' % json.dumps(d.get('alerts') or [], ensure_ascii=False))
print('errors=%s' % json.dumps(d.get('errors') or [], ensure_ascii=False))
PY
else echo "status_missing"; fi
echo "portal_status=$(test -f /opt/stacks/portal/html/dispatcher/status.json && echo yes || echo no)"
echo "admin_portal_status=$(test -f /opt/stacks/portal/html/admin/status.json && echo yes || echo no)"
`).trim();
  console.log(out);
  return out;
}

function apply() {
  const scriptPath = process.env.DISPATCHER_COLLECTOR || path.join(REPO_ROOT, 'infra/dispatcher/stratum_dispatcher_collect.py');
  const body = fs.readFileSync(scriptPath, 'utf8');
  const b64 = Buffer.from(body, 'utf8').toString('base64');
  const stamp = `dispatcher-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/root/stratum-opt-backup/${stamp}`;
  const script = `set -euo pipefail
umask 077
mkdir -p ${b}
for f in /usr/local/bin/stratum-dispatcher-collect.py /etc/systemd/system/stratum-dispatcher-collect.service /etc/systemd/system/stratum-dispatcher-collect.timer; do
  [ -f "$f" ] && cp -a "$f" "${b}/$(basename "$f").before" || true
done
base64 -d > /usr/local/bin/stratum-dispatcher-collect.py <<'B64'
${b64}
B64
chmod 755 /usr/local/bin/stratum-dispatcher-collect.py
python3 -m py_compile /usr/local/bin/stratum-dispatcher-collect.py
cat > /etc/systemd/system/stratum-dispatcher-collect.service <<'EOS'
${UNIT_SERVICE}EOS
cat > /etc/systemd/system/stratum-dispatcher-collect.timer <<'EOS'
${UNIT_TIMER}EOS
systemctl daemon-reload
systemctl enable --now stratum-dispatcher-collect.timer
systemctl start stratum-dispatcher-collect.service
echo APPLIED
`;
  console.log(ssh(script).trim().split('\n').slice(-1)[0]);
  const st = status();
  const state = { stamp, backup: b, at: new Date().toISOString() };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  fs.writeFileSync(path.join(OUT, `dispatcher-${stamp}.json`), JSON.stringify({ ...state, status: st }, null, 2));
  if (!/^timer=active/m.test(st) || !/^status_ts=/m.test(st)) {
    console.error('VERIFY FAILED'); process.exit(1);
  }
  if (!/"code":/.test(st) || /"alerts": \[\]/.test(st) || /alerts=\[\]/.test(st)) {
    console.log('alerts empty or none (ok if host is healthy)');
  }
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const out = ssh(`set -u
systemctl disable --now stratum-dispatcher-collect.timer >/dev/null 2>&1 || true
systemctl stop stratum-dispatcher-collect.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/stratum-dispatcher-collect.service /etc/systemd/system/stratum-dispatcher-collect.timer
systemctl daemon-reload
for f in stratum-dispatcher-collect.py stratum-dispatcher-collect.service stratum-dispatcher-collect.timer; do
  [ -f "${st.backup}/$f.before" ] && cp -a "${st.backup}/$f.before" "$( [ "$f" = stratum-dispatcher-collect.py ] && echo /usr/local/bin/$f || echo /etc/systemd/system/$f )" || true
done
rm -rf /opt/stacks/portal/html/dispatcher
echo ROLLED_BACK
`);
  console.log(out.trim());
  fs.writeFileSync(path.join(OUT, `dispatcher-rollback-${st.stamp}.json`), JSON.stringify({ ...st, mode: 'rollback', at: new Date().toISOString() }, null, 2));
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else throw new Error('usage: --status|--apply|--rollback');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 800)); process.exit(1); }
