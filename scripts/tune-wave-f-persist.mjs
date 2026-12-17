#!/usr/bin/env node
// Волна F: перенос runtime-лимитов памяти/swap (и CPU фоновым) в compose/Portainer.
// Защита: export текущего compose → backup → правка → docker compose config -q → deploy →
// проверка контейнеров/лимитов/HTTP → авто-откат стека при ошибке. Секреты не печатаются.
// Использование:
//   node scripts/tune-wave-f-persist.mjs --plan
//   node scripts/tune-wave-f-persist.mjs --apply [onlyStack]
//   node scripts/tune-wave-f-persist.mjs --rollback-stack <stack>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'wave-f-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 180000) {
  return execFileSync('ssh', [
    '-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8',
    '-p', '2222', HOST, 'sudo -n bash -s'
  ], { input: script, timeout, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function toBytes(s) {
  const m = String(s).trim().match(/^(\d+(?:\.\d+)?)([kmg])?$/i);
  if (!m) throw new Error('bad size ' + s);
  const mul = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[(m[2] || '').toLowerCase()] || 1;
  return Math.round(Number(m[1]) * mul);
}

const wb = JSON.parse(fs.readFileSync(path.join(OUT, 'wave-b-wave-b-20261217T053438Z.json'), 'utf8'));
if (!wb.targets) throw new Error('no targets in wave B report');
const TARGETS = wb.targets;
const CPUS = {
  'dsh|memory-index': 3,
  'stt|stt': 2,
  'code|code': 2,
  'plane|worker': 2,
  'plane|beat-worker': 1
};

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
  const byStack = {};
  for (const [container, lim] of Object.entries(TARGETS)) {
    const meta = cm[container];
    if (!meta || !meta.project) continue;
    (byStack[meta.project] ||= []).push({
      container, service: meta.service, mem: lim.mem, total: lim.total,
      memBytes: toBytes(lim.mem), totalBytes: toBytes(lim.total),
      cpus: CPUS[`${meta.project}|${meta.service}`] || null
    });
  }
  return byStack;
}

function stackList(arr) {
  return arr.map((x) => x.service).sort();
}

function parseSections(lines) {
  let start = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (/^services:\s*(#.*)?$/.test(lines[i])) { start = i; break; }
  }
  if (start < 0) throw new Error('no services section');
  for (let i = start + 1; i < lines.length; i++) {
    if (/^[^\s#][^:]*:\s*(#.*)?$/.test(lines[i])) { end = i; break; }
  }
  const svcs = [];
  for (let i = start + 1; i < end; i++) {
    const m = lines[i].match(/^  ([A-Za-z0-9_.-]+):\s*(#.*)?$/);
    if (m) svcs.push({ name: m[1], line: i });
  }
  for (let j = 0; j < svcs.length; j++) svcs[j].end = j + 1 < svcs.length ? svcs[j + 1].line : end;
  return { start, end, svcs };
}

function injectLimits(text, stack, entries) {
  const lines = text.split('\n');
  const { svcs } = parseSections(lines);
  const svcMap = new Map(svcs.map((s) => [s.name, s]));
  const added = [];
  const missing = [];
  const replaceAt = (idx, key, value) => { lines[idx] = `    ${key}: ${value}`; };
  // Сначала заменяем существующие поля, затем вставляем отсутствующие после ключа сервиса.
  for (const e of entries) {
    const s = svcMap.get(e.service);
    if (!s) { missing.push(e.service); continue; }
    const fieldVals = [['mem_limit', e.mem], ['memswap_limit', e.total]];
    if (e.cpus) fieldVals.push(['cpus', String(e.cpus)]);
    const toInsert = [];
    for (const [key, val] of fieldVals) {
      let found = -1;
      for (let i = s.line + 1; i < s.end; i++) {
        if (new RegExp(`^    ${key}:`).test(lines[i])) { found = i; break; }
      }
      if (found >= 0) {
        const cur = lines[found].replace(new RegExp(`^    ${key}:\\s*`), '').trim();
        if (cur !== String(val)) { replaceAt(found, key, val); added.push(`${stack}/${e.service}: ${key} ${cur} -> ${val}`); }
      } else {
        toInsert.push([key, val]);
        added.push(`${stack}/${e.service}: +${key} ${val}`);
      }
    }
    if (toInsert.length) {
      const ins = toInsert.map(([k, v]) => `    ${k}: ${v}`);
      lines.splice(s.line + 1, 0, ...ins);
      // сдвигаем индексы всех сервисов после вставки
      for (const x of svcs) {
        if (x.line > s.line) x.line += ins.length;
        if (x.end > s.line) x.end += ins.length;
      }
      for (const x of svcMap.values()) { /* те же объекты */ }
    }
  }
  return { text: lines.join('\n'), added, missing };
}

function validateOnHost(composeText, expectedServices) {
  const b64 = Buffer.from(composeText, 'utf8').toString('base64');
  const script = `set -euo pipefail
umask 077
T=$(mktemp /tmp/stratum-compose-check.XXXXXX)
trap 'rm -f "$T"' EXIT
base64 -d > "$T" <<'B64'
${b64}
B64
if ! docker compose -f "$T" config --no-interpolate -q >/dev/null 2>&1; then echo "VALID=0"; exit 20; fi
S=$(docker compose -f "$T" config --no-interpolate --services 2>/dev/null | sort | tr '\\n' ',' )
echo "VALID=1"
echo "SERVICES=$S"
`;
  let out;
  try { out = ssh(script, 120000); }
  catch (e) { throw new Error('compose validation failed (syntax/config)'); }
  const m = out.match(/VALID=(\d+)/);
  if (!m || m[1] !== '1') throw new Error('compose validation failed');
  const sm = out.match(/SERVICES=(.*)/);
  const svcs = sm ? sm[1].split(',').filter(Boolean).sort() : [];
  const exp = [...expectedServices].sort();
  if (JSON.stringify(svcs) !== JSON.stringify(exp)) {
    throw new Error(`service list mismatch after edit: got ${svcs.join(',')} want ${exp.join(',')}`);
  }
  return true;
}

function stackState(stack, entries) {
  const targets = entries.map((e) => e.container).join(' ');
  const checks = entries.map((e) => `check ${e.container} ${e.memBytes} ${e.totalBytes} ${e.cpus ? e.cpus * 1e9 : 0} || rc=1`).join('\n');
  const script = `set -u
check() {
  c=$1; mem=$2; sw=$3; cpu=$4
  raw=$(docker inspect -f '{{.State.Running}}|{{if index .State "Health"}}{{index .State "Health" "Status"}}{{end}}|{{.HostConfig.Memory}}|{{.HostConfig.MemorySwap}}|{{.HostConfig.NanoCpus}}' "$c" 2>/dev/null) || { echo "MISSING $c"; return 1; }
  IFS='|' read -r run health amem asw acpu <<EOF2
$raw
EOF2
  [ "$run" = "true" ] || { echo "NOT_RUNNING $c run=$run"; return 1; }
  if [ -n "$health" ] && [ "$health" != "healthy" ]; then echo "HEALTH $c $health"; return 1; fi
  [ "$amem" = "$mem" ] || { echo "MEM_MISMATCH $c $amem want=$mem"; return 1; }
  [ "$asw" = "$sw" ] || { echo "SWAP_MISMATCH $c $asw want=$sw"; return 1; }
  if [ "$cpu" != "0" ] && [ "$acpu" != "$cpu" ]; then echo "CPU_MISMATCH $c $acpu want=$cpu"; return 1; fi
  return 0
}
check_all() {
  rc=0
  ${checks}
  return $rc
}
for i in $(seq 1 90); do
  if out=$(check_all 2>&1); then echo "STACK_READY"; exit 0; fi
  last="$out"
  sleep 2
done
echo "STACK_NOT_READY $last"
docker ps -a --filter label=com.docker.compose.project=${stack} --format '{{.Names}}|{{.Status}}'
exit 30
`;
  return ssh(script, 240000);
}

function inspectLimit(container) {
  const out = ssh(`docker inspect -f '{{.State.Running}}|{{.HostConfig.Memory}}|{{.HostConfig.MemorySwap}}|{{.HostConfig.NanoCpus}}' ${container} 2>/dev/null || true`).trim();
  const [run, mem, sw, cpu] = out.split('|');
  return { running: run === 'true', mem: Number(mem || 0), swap: Number(sw || 0), cpus: Number(cpu || 0) };
}

function httpCode(url) {
  try {
    const out = ssh(`curl -s -o /dev/null -w '%{http_code}' --max-time 8 ${url} || echo 000`).trim();
    return out;
  } catch { return '000'; }
}

function deployStack(stack, file) {
  const out = execFileSync('node', ['scripts/portainer-stack.mjs', 'deploy', stack, file], { cwd: '/workspace', encoding: 'utf8', timeout: 60000 });
  return out.trim().split('\n').slice(-1)[0];
}

function applyStack(stack, entries, backupDir, stamp) {
  const sdir = path.join(backupDir, 'stacks', stack);
  fs.mkdirSync(sdir, { recursive: true, mode: 0o700 });
  execFileSync('node', ['scripts/portainer-stack.mjs', 'export', stack, sdir], { cwd: '/workspace', encoding: 'utf8', timeout: 60000 });
  const oldFile = path.join(sdir, 'compose.yml');
  const oldText = fs.readFileSync(oldFile, 'utf8');
  const parsed = parseSections(oldText.split('\n'));
  const oldServices = parsed.svcs.map((s) => s.name);
  const { text: newText, added, missing } = injectLimits(oldText, stack, entries);
  if (missing.length) { const e = new Error(`service(s) not found in compose of ${stack}: ${missing.join(',')}`); e.noRollback = true; throw e; }
  try { validateOnHost(newText, oldServices); } catch (e) { e.noRollback = true; throw e; }
  const newFile = path.join(sdir, 'compose.with-limits.yml');
  fs.writeFileSync(newFile, newText, { mode: 0o600 });
  const beforeDsh = stack === 'dsh' ? ssh(`docker inspect -f '{{.State.StartedAt}}' dsh`).trim() : '';
  const deployOut = deployStack(stack, newFile);
  let readyOut;
  try { readyOut = stackState(stack, entries); }
  catch (e) {
    readyOut = String(e.stdout || e.message || '');
    throw new Error(`${stack}: not ready after deploy: ${readyOut.slice(-400)}`);
  }
  if (stack === 'dsh') {
    const after = ssh(`docker inspect -f '{{.State.StartedAt}}' dsh`).trim();
    if (after !== beforeDsh) throw new Error(`dsh container restarted during dsh stack update (${beforeDsh} -> ${after})`);
  }
  if (stack === 'plane' || stack === 'infra' || stack === 'dsh') {
    for (let i = 0; i < 45; i++) {
      const a = httpCode('https://agents.offlinenet.io/');
      const p = httpCode('https://plane.offlinenet.io/');
      const okA = ['200', '301', '302', '303', '307', '308', '401', '403'].includes(a);
      const okP = ['200', '301', '302', '303', '307', '308', '401', '403'].includes(p);
      if (okA && okP) break;
      if (i === 44) throw new Error(`${stack}: HTTP check failed agents=${a} plane=${p}`);
      sleep(2000);
    }
  }
  return { stack, deployOut, readyOut: readyOut.trim().split('\n').slice(-1)[0], added, services: oldServices, backup: oldFile, candidate: newFile };
}

function rollbackStackFromDir(stack, backupDir) {
  const oldFile = path.join(backupDir, 'stacks', stack, 'compose.yml');
  if (!fs.existsSync(oldFile)) throw new Error('backup compose not found: ' + oldFile);
  const oldText = fs.readFileSync(oldFile, 'utf8');
  const services = parseSections(oldText.split('\n')).svcs.map((s) => s.name);
  const cm = hostPs();
  const entries = Object.entries(cm).filter(([, m]) => m.project === stack).map(([container, m]) => ({ container, service: m.service }));
  let out;
  try { out = deployStack(stack, oldFile); }
  catch (e) { return { stack, ok: false, error: String(e.message || e) }; }
  let ready = '';
  try {
    // ждём, что контейнеры снова running (лимиты старые, проверяем только статус)
    ready = ssh(`for i in $(seq 1 60); do ok=1; for c in ${entries.map((e) => e.container).join(' ')}; do r=$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null || echo false); [ "$r" = "true" ] || ok=0; done; [ "$ok" = "1" ] && { echo ROLLBACK_READY; exit 0; }; sleep 2; done; echo ROLLBACK_NOT_READY; exit 31`);
  } catch (e) { ready = String(e.stdout || e.message); return { stack, ok: false, error: ready }; }
  return { stack, ok: true, deployOut: out.trim().split('\n').slice(-1)[0] };
}

function loadState() {
  if (!fs.existsSync(STATE)) return { stamp: '', backupDir: '', applied: [] };
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}

function main() {
  const mode = process.argv[2] || '--plan';
  if (mode === '--plan') {
    const by = buildPlan();
    const out = {};
    for (const [stack, entries] of Object.entries(by).sort()) out[stack] = entries.map((e) => `${e.container}(${e.service}) mem=${e.mem} total=${e.total}${e.cpus ? ' cpus=' + e.cpus : ''}`);
    console.log(JSON.stringify({ stacks: Object.keys(by).sort(), mapping: out, portainer_standalone: TARGETS.portainer ? 'timer keeps portainer limit' : null }, null, 2));
    return;
  }
  if (mode === '--apply') {
    const only = process.argv[3] || '';
    let state;
    if (only) {
      state = loadState();
      if (!state.stamp) {
        state = { stamp: new Date().toISOString().replace(/[:.]/g, '').slice(0, 15), backupDir: '', applied: [] };
        state.backupDir = path.join('/workspace/inbox/backups', state.stamp + '-persist');
      }
    } else {
      state = { stamp: new Date().toISOString().replace(/[:.]/g, '').slice(0, 15), backupDir: '', applied: [] };
      state.backupDir = path.join('/workspace/inbox/backups', state.stamp + '-persist');
    }
    fs.mkdirSync(path.join(state.backupDir, 'stacks'), { recursive: true, mode: 0o700 });
    const order = ['beszel', 'spiral-site', 'stub', 'school', 'portal', 'x-ui', 'ingress', 'stratum-mcp', 'search-mcp', 'plane-hook', 'tgbridge-test', 'monitor', 'search', 'counter', 'code', 'stt', 'tgbridge', 'btc', 'infra', 'dsh', 'plane'];
    const by = buildPlan();
    const stacks = only ? [only] : order.filter((s) => by[s]);
    for (const s of Object.keys(by)) if (!stacks.includes(s) && !only) throw new Error('unplanned stack ' + s);
    const results = [];
    for (const stack of stacks) {
      if (!by[stack]) throw new Error('no targets for stack ' + stack);
      console.log(`[${stack}] deploying ${by[stack].map((e) => e.container).join(',')} ...`);
      try {
        const r = applyStack(stack, by[stack], state.backupDir, state.stamp);
        results.push(r);
        if (!state.applied.includes(stack)) state.applied.push(stack);
        state.updatedAt = new Date().toISOString();
        fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
        console.log(`[${stack}] OK: ${r.added.length} fields; ${r.added.slice(0, 4).join('; ')}${r.added.length > 4 ? ' ...' : ''}`);
      } catch (e) {
        console.error(`[${stack}] FAILED: ${String(e.message || e).slice(0, 500)}`);
        if (!e.noRollback) {
          try {
            const rb = rollbackStackFromDir(stack, state.backupDir);
            console.error(`[${stack}] rollback: ${JSON.stringify(rb)}`);
          } catch (re) { console.error(`[${stack}] rollback error: ${String(re.message || re).slice(0, 300)}`); }
        } else {
          console.error(`[${stack}] (deploy не выполнялся — откат не требуется)`);
        }
        state.failed = { stack, error: String(e.message || e).slice(0, 800), at: new Date().toISOString() };
        state.updatedAt = new Date().toISOString();
        fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
        fs.writeFileSync(path.join(OUT, `wave-f-${state.stamp}.json`), JSON.stringify({ wave: 'f', mode: 'apply', ...state, results }, null, 2));
        process.exit(1);
      }
    }
    state.updatedAt = new Date().toISOString();
    fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
    fs.writeFileSync(path.join(OUT, `wave-f-${state.stamp}.json`), JSON.stringify({ wave: 'f', mode: 'apply', ...state, results }, null, 2));
    console.log(JSON.stringify({ ok: true, stamp: state.stamp, applied: state.applied, backup: state.backupDir, results: results.map((r) => ({ stack: r.stack, added: r.added.length, services: r.services })) }, null, 2));
    return;
  }
  if (mode === '--rollback-stack') {
    const stack = process.argv[3];
    if (!stack) throw new Error('usage: --rollback-stack <stack>');
    const st = loadState();
    if (!st.backupDir) throw new Error('no state');
    const r = rollbackStackFromDir(stack, st.backupDir);
    console.log(JSON.stringify(r, null, 2));
    if (!r.ok) process.exit(1);
    return;
  }
  throw new Error('unknown mode ' + mode);
}

try { main(); } catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 800)); process.exit(1); }
