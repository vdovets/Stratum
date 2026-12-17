#!/usr/bin/env node
// Выкладка страницы диспетчерской на портал (backup → build+test → install → verify).
// Строит портал на хосте из текущего workspace (/srv/stratum/volume), т.к. изменения
// ещё не влиты в main; после мержа PR штатная выкладка deploy-tgbridge.sh --portal-only.
// Использование: node scripts/deploy-portal-dispatcher.mjs --status|--apply|--rollback
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'portal-dispatcher-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 240000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function status() {
  const out = ssh(`set -u
echo "page=$(test -f /opt/stacks/portal/html/dispatcher.html && echo yes || echo no)"
echo "status=$(test -f /opt/stacks/portal/html/dispatcher/status.json && echo yes || echo no)"
if [ -f /opt/stacks/portal/html/dispatcher/status.json ]; then python3 -c "import json; d=json.load(open('/opt/stacks/portal/html/dispatcher/status.json')); print('status_ts=%s alerts=%s' % (d.get('ts'), len(d.get('alerts') or [])))"; fi
echo "http_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://core.offlinenet.io/dispatcher.html || echo 000)"
echo "http_status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://core.offlinenet.io/dispatcher/status.json || echo 000)"
echo "collector=$(systemctl is-active stratum-dispatcher-collect.timer 2>/dev/null)"
`).trim();
  console.log(out);
  return out;
}

function apply() {
  const stamp = `dispatcher-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/opt/stacks/portal/html.bak-${stamp}`;
  const tmp = `/tmp/portal-out-${stamp}`;
  const script = `set -euo pipefail
umask 022
cd /srv/stratum/volume
rm -rf ${tmp}
PORTAL_OUT=${tmp} PORTAL_COMMIT=dispatcher python3 docs/portal/build.py >/tmp/portal-build-${stamp}.log 2>&1
python3 docs/portal/test_portal.py ${tmp} >/tmp/portal-test-${stamp}.log 2>&1
chmod -R a+rX ${tmp}
rm -rf ${b}
cp -a /opt/stacks/portal/html ${b}
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete ${tmp}/ /opt/stacks/portal/html/
else
  find /opt/stacks/portal/html -mindepth 1 -delete
  cp -a ${tmp}/. /opt/stacks/portal/html/
fi
chmod -R a+rX /opt/stacks/portal/html
rm -rf ${tmp}
systemctl start stratum-dispatcher-collect.service
echo "page=$(test -f /opt/stacks/portal/html/dispatcher.html && echo yes || echo no)"
echo "status=$(test -f /opt/stacks/portal/html/dispatcher/status.json && echo yes || echo no)"
grep -q "Диспетчерская" /opt/stacks/portal/html/dispatcher.html && echo page_title=ok || echo page_title=missing
python3 -c "import json; d=json.load(open('/opt/stacks/portal/html/dispatcher/status.json')); print('status_json=ok running=%s swap_used=%s alerts=%s' % (d['containers']['running'], d['swap']['used'], len(d.get('alerts') or [])))"
docker exec portal wget -qO- http://127.0.0.1/dispatcher.html 2>/dev/null | grep -q "Диспетчерская" && echo nginx_page=ok || echo nginx_page=missing
docker exec portal wget -qO- http://127.0.0.1/dispatcher/status.json 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print('nginx_status=ok running=%s' % d['containers']['running'])"
echo http_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://core.offlinenet.io/dispatcher.html || echo 000)
echo BACKUP=${b}
`;
  const out = ssh(script, 300000);
  console.log(out.trim());
  const state = { stamp, backup: b, at: new Date().toISOString() };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  fs.writeFileSync(path.join(OUT, `portal-dispatcher-${stamp}.json`), JSON.stringify({ ...state, verify: out.trim() }, null, 2));
  if (!/^page=yes/m.test(out) || !/^status=yes/m.test(out) || !/^status_json=ok/m.test(out) || !/^page_title=ok/m.test(out)) {
    throw new Error('portal verify failed');
  }
  if (!/^http_code=(200|401)$/m.test(out)) throw new Error('external HTTP check failed');
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const out = ssh(`set -euo pipefail
test -d ${st.backup}
find /opt/stacks/portal/html -mindepth 1 -delete
cp -a ${st.backup}/. /opt/stacks/portal/html/
chmod -R a+rX /opt/stacks/portal/html
systemctl start stratum-dispatcher-collect.service || true
test -f /opt/stacks/portal/html/index.html && echo restored=yes
echo http_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://core.offlinenet.io/ || echo 000)
`);
  console.log(out.trim());
  fs.writeFileSync(path.join(OUT, `portal-dispatcher-rollback-${st.stamp}.json`), JSON.stringify({ ...st, mode: 'rollback', at: new Date().toISOString(), verify: out.trim() }, null, 2));
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else throw new Error('usage: --status|--apply|--rollback');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 800)); process.exit(1); }
