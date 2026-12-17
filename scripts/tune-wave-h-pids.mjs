#!/usr/bin/env node
// Волна H: pids_limit для Node/служебных контейнеров (второе мнение: 512–2048),
// перенос в live-compose Portainer (backup → validate → deploy → verify → rollback).
// DSH-контейнер не пересоздаётся и не меняется; ему pids-limit ставится runtime.
// Использование: node scripts/tune-wave-h-pids.mjs --status|--apply|--rollback
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'wave-h-state.json');
fs.mkdirSync(OUT, { recursive: true });

const LIMITS = {
  tgbridge: 512,
  'tgbridge-test': 512,
  npm: 1024,
  'stratum-mcp': 512,
  'search-mcp': 512,
  'spiral-gateway': 512,
  'dsh-laptop-proxy-1': 512,
  'memory-index': 1024
};
const ORDER = ['tgbridge', 'tgbridge-test', 'infra', 'stratum-mcp', 'search-mcp', 'dsh'];

function ssh(script, timeout = 180000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function hostPs() {
  const out = ssh(`docker ps --format '{{.Names}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}'`);
  const m = {};
  for (const l of out.trim().split('\n')) {
    const [name, project, service] = l.split('|');
    if (name) m[name] = { project, service };
  }
  return m;
}

function buildPlan() {
  const cm = hostPs();
  const by = {};
  for (const [container, pids] of Object.entries(LIMITS)) {
    const meta = cm[container];
    if (!meta) continue;
    (by[meta.project] ||= []).push({ container, service: meta.service, pids });
  }
  return by;
}

function parseSections(lines) {
  let start = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) if (/^services:\s*(#.*)?$/.test(lines[i])) { start = i; break; }
  if (start < 0) throw new Error('no services section');
  for (let i = start + 1; i < lines.length; i++) if (/^[^\s#][^:]*:\s*(#.*)?$/.test(lines[i])) { end = i; break; }
  const svcs = [];
  for (let i = start + 1; i < end; i++) {
    const m = lines[i].match(/^  ([A-Za-z0-9_.-]+):\s*(#.*)?$/);
    if (m) svcs.push({ name: m[1], line: i });
  }
  for (let j = 0; j < svcs.length; j++) svcs[j].end = j + 1 < svcs.length ? svcs[j + 1].line : end;
  return { svcs };
}

function injectPids(text, entries) {
  const lines = text.split('\n');
  const svcs = parseSections(lines).svcs;
  const map = new Map(svcs.map((s) => [s.name, s]));
  const added = [];
  const missing = [];
  for (const e of entries) {
    const s = map.get(e.service);
    if (!s) { missing.push(e.service); continue; }
    let found = -1;
    for (let i = s.line + 1; i < s.end; i++) if (/^    pids_limit:/.test(lines[i])) { found = i; break; }
    if (found >= 0) {
      const cur = lines[found].replace(/^    pids_limit:\s*/, '').trim();
      if (cur !== String(e.pids)) { lines[found] = `    pids_limit: ${e.pids}`; added.push(`${e.service}: ${cur} -> ${e.pids}`); }
    } else {
      lines.splice(s.line + 1, 0, `    pids_limit: ${e.pids}`);
      for (const x of svcs) { if (x.line > s.line) x.line++; if (x.end > s.line) x.end++; }
      added.push(`${e.service}: +pids_limit ${e.pids}`);
    }
  }
  return { text: lines.join('\n'), added, missing };
}

function validateOnHost(composeText, expectedServices) {
  const b64 = Buffer.from(composeText, 'utf8').toString('base64');
  const script = `set -euo pipefail
umask 077
T=$(mktemp /tmp/stratum-pids-check.XXXXXX)
trap 'rm -f "$T"' EXIT
base64 -d > "$T" <<'B64'
${b64}
B64
if ! docker compose -f "$T" config --no-interpolate -q >/dev/null 2>&1; then echo VALID=0; exit 20; fi
echo VALID=1
echo "SERVICES=$(docker compose -f "$T" config --no-interpolate --services 2>/dev/null | sort | tr '\\n' ',')"
`;
  let out;
  try { out = ssh(script, 120000); } catch { throw new Error('compose validation failed'); }
  if (!/VALID=1/.test(out)) throw new Error('compose validation failed');
  const m = out.match(/SERVICES=(.*)/);
  const svcs = m ? m[1].split(',').filter(Boolean).sort() : [];
  if (JSON.stringify(svcs) !== JSON.stringify([...expectedServices].sort())) throw new Error('service list mismatch');
}

function deployStack(stack, file) {
  return execFileSync('node', ['scripts/portainer-stack.mjs', 'deploy', stack, file], { cwd: '/workspace', encoding: 'utf8', timeout: 60000 }).trim().split('\n').slice(-1)[0];
}

function waitStack(stack, entries) {
  const checks = entries.map((e) => `check ${e.container} ${e.pids}`).join('\n');
  const script = `set -u
check() {
  c=$1; want=$2
  raw=$(docker inspect -f '{{.State.Running}}|{{if index .State "Health"}}{{index .State "Health" "Status"}}{{end}}|{{.HostConfig.PidsLimit}}' "$c" 2>/dev/null) || { echo "MISSING $c"; return 1; }
  IFS='|' read -r run health pids <<EOF2
$raw
EOF2
  [ "$run" = "true" ] || { echo "NOT_RUNNING $c"; return 1; }
  if [ -n "$health" ] && [ "$health" != "healthy" ]; then echo "HEALTH $c $health"; return 1; fi
  [ "$pids" = "$want" ] || { echo "PIDS_MISMATCH $c $pids want=$want"; return 1; }
  return 0
}
check_all() { rc=0; ${checks} || rc=1; return $rc; }
for i in $(seq 1 90); do
  if out=$(check_all 2>&1); then echo STACK_READY; exit 0; fi
  last="$out"; sleep 2
done
echo "STACK_NOT_READY $last"; exit 30
`;
  return ssh(script, 240000);
}

function applyStack(stack, entries, backupDir) {
  const sdir = path.join(backupDir, 'stacks', stack);
  fs.mkdirSync(sdir, { recursive: true, mode: 0o700 });
  execFileSync('node', ['scripts/portainer-stack.mjs', 'export', stack, sdir], { cwd: '/workspace', encoding: 'utf8', timeout: 60000 });
  const oldFile = path.join(sdir, 'compose.yml');
  const oldText = fs.readFileSync(oldFile, 'utf8');
  const oldServices = parseSections(oldText.split('\n')).svcs.map((s) => s.name);
  const { text: newText, added, missing } = injectPids(oldText, entries);
  if (missing.length) throw new Error('service not found: ' + missing.join(','));
  try { validateOnHost(newText, oldServices); } catch (e) { e.noRollback = true; throw e; }
  const newFile = path.join(sdir, 'compose.with-pids.yml');
  fs.writeFileSync(newFile, newText, { mode: 0o600 });
  const beforeDsh = stack === 'dsh' ? ssh(`docker inspect -f '{{.State.StartedAt}}' dsh`).trim() : '';
  const deployOut = deployStack(stack, newFile);
  let ready;
  try { ready = waitStack(stack, entries); } catch (e) { throw new Error(`${stack}: not ready: ${String(e.stdout || e.message).slice(-400)}`); }
  if (stack === 'dsh') {
    const after = ssh(`docker inspect -f '{{.State.StartedAt}}' dsh`).trim();
    if (after !== beforeDsh) throw new Error(`dsh restarted during dsh stack update (${beforeDsh} -> ${after})`);
  }
  return { stack, deployOut, ready: ready.trim().split('\n').slice(-1)[0], added, services: oldServices };
}

function rollbackStack(stack, backupDir) {
  const oldFile = path.join(backupDir, 'stacks', stack, 'compose.yml');
  execFileSync('node', ['scripts/portainer-stack.mjs', 'deploy', stack, oldFile], { cwd: '/workspace', encoding: 'utf8', timeout: 60000 });
  return { stack, ok: true };
}

function status() {
  const out = ssh(`set -u
for c in tgbridge tgbridge-test npm stratum-mcp search-mcp spiral-gateway dsh-laptop-proxy-1 memory-index dsh; do
  printf '%s ' "$c"; docker inspect -f 'pids={{.HostConfig.PidsLimit}} run={{.State.Running}}' "$c" 2>/dev/null || echo missing
done
echo "running=$(docker ps -q | wc -l) restarting=$(docker ps -q --filter status=restarting | wc -l) unhealthy=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "dsh_started=$(docker inspect -f '{{.State.StartedAt}}' dsh)"
echo "agents=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://agents.offlinenet.io/) plane=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://plane.offlinenet.io/)"
`).trim();
  console.log(out);
  return out;
}

function apply() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
  const backupDir = `/workspace/inbox/backups/${stamp}-pids`;
  fs.mkdirSync(path.join(backupDir, 'stacks'), { recursive: true, mode: 0o700 });
  const by = buildPlan();
  const results = [];
  for (const stack of ORDER) {
    if (!by[stack]) continue;
    console.log(`[${stack}] pids: ${by[stack].map((e) => e.container + '=' + e.pids).join(', ')} ...`);
    try {
      const r = applyStack(stack, by[stack], backupDir);
      results.push(r);
      console.log(`[${stack}] OK: ${r.added.join('; ')}`);
    } catch (e) {
      console.error(`[${stack}] FAILED: ${String(e.message || e).slice(0, 500)}`);
      if (!e.noRollback) {
        try { console.error('rollback:', JSON.stringify(rollbackStack(stack, backupDir))); } catch (re) { console.error('rollback error:', String(re.message || re).slice(0, 300)); }
      }
      fs.writeFileSync(path.join(OUT, `wave-h-${stamp}.json`), JSON.stringify({ wave: 'h', stamp, backupDir, results, failed: stack, error: String(e.message || e).slice(0, 500) }, null, 2));
      process.exit(1);
    }
  }
  // DSH: pids только runtime (compose dsh не меняем, чтобы не пересоздавать контейнер сессии)
  let dshPids = 'not-set';
  try {
    ssh(`docker update --pids-limit 2048 dsh >/dev/null && docker inspect -f '{{.HostConfig.PidsLimit}}' dsh`);
    dshPids = ssh(`docker inspect -f '{{.HostConfig.PidsLimit}}' dsh`).trim();
  } catch (e) { dshPids = 'error:' + String(e.message || e).slice(0, 120); }
  const st = status();
  fs.writeFileSync(STATE, JSON.stringify({ stamp, backupDir, at: new Date().toISOString() }, null, 2));
  fs.writeFileSync(path.join(OUT, `wave-h-${stamp}.json`), JSON.stringify({ wave: 'h', stamp, backupDir, results, dsh_pids_runtime: dshPids, status: st }, null, 2));
  console.log(JSON.stringify({ ok: true, stamp, backupDir, results: results.map((r) => ({ stack: r.stack, added: r.added })), dsh_pids_runtime: dshPids }, null, 2));
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const by = buildPlan();
  const out = [];
  for (const stack of [...ORDER].reverse()) {
    if (!by[stack]) continue;
    out.push(rollbackStack(stack, st.backupDir));
  }
  console.log(JSON.stringify({ rolledback: out, status: status() }, null, 2));
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else throw new Error('usage: --status|--apply|--rollback');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 800)); process.exit(1); }
