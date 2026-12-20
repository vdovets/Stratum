#!/usr/bin/env node
/**
 * @file scripts/beszel-key-rotate.mjs
 * @role Ротация пары beszel KEY/TOKEN (hub↔agent): новый SSH-ключ хаба,
 *   новый token в fingerprints, обновление Portainer env, перезапуск и
 *   проверка WebSocket/HTTP; авто-откат при ошибке.
 * @invariants Значения KEY/TOKEN не печатаются; бэкап (600) с ключом и БД;
 *   откат восстанавливает старые ключ/токен/env.
 * Использование:
 *   node scripts/beszel-key-rotate.mjs --plan
 *   node scripts/beszel-key-rotate.mjs --apply
 *   node scripts/beszel-key-rotate.mjs --rollback <бэкап-каталог>
 */
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const KEY_FILE = '/opt/stacks/beszel/data/id_ed25519';
const DB_FILE = '/opt/stacks/beszel/data/data.db';
const HOST_BACKUP_ROOT = '/srv/stratum/volume/inbox/backups';

export function shQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`;
}
export function validateEnv(env) {
  const map = Object.fromEntries((env || []).map((e) => [e.name, String(e.value ?? '')]));
  if (!map.KEY || !map.KEY.startsWith('ssh-ed25519 ')) throw new Error('beszel KEY не похож на ssh-ed25519');
  if (!map.TOKEN || map.TOKEN.length < 20) throw new Error('beszel TOKEN отсутствует/короткий');
  return map;
}
export function buildEnv(env, key, token) {
  const map = new Map((env || []).map((e) => [e.name, { ...e }]));
  const set = (name, value) => {
    const cur = map.get(name);
    map.set(name, cur ? { ...cur, value } : { name, value });
  };
  set('KEY', key);
  set('TOKEN', token);
  return [...map.values()];
}

function sshArgs() {
  return [
    '-i', process.env.BESZEL_SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum',
    '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=10', '-p', String(process.env.BESZEL_SSH_PORT || '2222'),
    `${process.env.BESZEL_SSH_USER || 'agent'}@${process.env.BESZEL_SSH_HOST || '82.23.177.216'}`,
  ];
}
function sshRun(input, timeout = 120000) {
  const r = spawnSync('ssh', [...sshArgs(), 'sudo -n bash -s'], { input, encoding: 'utf8', timeout });
  if (r.error) throw new Error('ssh error');
  if (r.status !== 0) throw new Error('ssh exit ' + r.status + ': ' + String(r.stderr || '').slice(0, 240).replace(/ssh-ed25519\s+\S+/g, 'ssh-ed25519 <masked>'));
  return String(r.stdout || '').trim();
}

function apiConfig() {
  const base = (process.env.PORTAINER_URL || 'https://infra.offlinenet.io').replace(/\/+$/, '');
  const endpoint = String(process.env.PORTAINER_ENDPOINT || '3');
  const token = fs.readFileSync(process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token', 'utf8').trim();
  return { base, endpoint, token };
}
async function api(cfg, path, opts = {}) {
  const res = await fetch(cfg.base + path, {
    ...opts,
    headers: { 'X-API-Key': cfg.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path} -> ${res.status}`);
  try { return JSON.parse(text); } catch { return text; }
}
async function readStack(cfg) {
  const stacks = (await api(cfg, '/api/stacks')).filter((s) => Number(s.EndpointId) === Number(cfg.endpoint));
  const stack = stacks.find((s) => s.Name === (process.env.BESZEL_STACK || 'beszel'));
  if (!stack) throw new Error('stack beszel not found');
  const detail = await api(cfg, `/api/stacks/${stack.Id}`);
  const file = await api(cfg, `/api/stacks/${stack.Id}/file`);
  const compose = typeof file === 'string' ? file : (file?.StackFileContent || '');
  return { id: stack.Id, env: Array.isArray(detail.Env) ? detail.Env : [], compose };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function updateStack(cfg, id, compose, env) {
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await api(cfg, `/api/stacks/${id}?endpointId=${cfg.endpoint}`, {
        method: 'PUT', body: JSON.stringify({ stackFileContent: compose, env, prune: false }),
      });
      return;
    } catch (error) { lastErr = error; if (attempt < 5) await sleep(5000); }
  }
  throw lastErr;
}

function remoteState() {
  return `set -eu
/usr/bin/python3 - <<'PY'
import sqlite3, subprocess
db = sqlite3.connect("file:${DB_FILE}?mode=ro", uri=True)
rows = db.execute("select token, system from fingerprints").fetchall()
pub = subprocess.check_output(["ssh-keygen", "-y", "-f", "${KEY_FILE}"], text=True).strip()
print("rows=%d" % len(rows))
if len(rows) == 1:
    print("token_len=%d" % len(rows[0][0] or ""))
    print("system=%s" % rows[0][1])
print("pub_len=%d" % len(pub))
print("pub=" + pub)
PY
`;
}
function checkState(env) {
  const map = validateEnv(env);
  const out = sshRun(remoteState());
  const pub = (out.match(/^pub=(.+)$/m) || [])[1] || '';
  // token не печатаем: remoteState печатает только длину/систему; сверяем через отдельный безопасный запрос ниже
  const safe = `set -eu
export TOKEN=${shQuote(map.TOKEN)}
/usr/bin/python3 - <<'PY'
import sqlite3, os
db = sqlite3.connect("file:${DB_FILE}?mode=ro", uri=True)
rows = db.execute("select token from fingerprints").fetchall()
tok = os.environ["TOKEN"]
print("token_matches=%s" % ("true" if len(rows)==1 and rows[0][0]==tok else "false"))
PY
`;
  const t = sshRun(safe);
  return {
    rows: Number((out.match(/^rows=(\d+)/m) || [])[1] || 0),
    tokenMatches: /token_matches=true/.test(t),
    system: (out.match(/^system=(.+)$/m) || [])[1] || '',
    keyMatches: pub === map.KEY,
    pub,
    map,
  };
}

function backupHostFiles(backupHost) {
  sshRun(`set -euo pipefail
umask 077
mkdir -p ${shQuote(backupHost)}
cp -a ${KEY_FILE} ${shQuote(backupHost + '/id_ed25519.before')}
/usr/bin/python3 - <<'PY'
import sqlite3
src = sqlite3.connect("file:${DB_FILE}?mode=ro", uri=True)
dst = sqlite3.connect(${JSON.stringify(backupHost + '/data.db.before')})
src.backup(dst)
dst.close()
src.close()
PY
chmod 600 ${shQuote(backupHost + '/id_ed25519.before')} ${shQuote(backupHost + '/data.db.before')}
echo backup-ok
`);
}
function installNewKeyAndToken(newToken, backupHost) {
  const script = `set -euo pipefail
umask 077
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
ssh-keygen -t ed25519 -N '' -q -f "$TMP/id_ed25519"
install -m 600 "$TMP/id_ed25519" ${KEY_FILE}.new
mv ${KEY_FILE}.new ${KEY_FILE}
TOKEN=${shQuote(newToken)} /usr/bin/python3 - <<'PY'
import os, sqlite3
db = sqlite3.connect(${JSON.stringify(DB_FILE)}, timeout=20)
db.execute("update fingerprints set token=?", (os.environ["TOKEN"],))
db.commit()
db.close()
print("token-updated")
PY
cat "$TMP/id_ed25519.pub"
`;
  const out = sshRun(script);
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  const pub = lines.filter((l) => l.startsWith('ssh-ed25519 ')).pop();
  if (!pub || !/token-updated/.test(out)) throw new Error('install new key/token failed');
  return pub;
}
function restoreOld(backupHost, oldToken) {
  sshRun(`set -euo pipefail
umask 077
install -m 600 ${shQuote(backupHost + '/id_ed25519.before')} ${KEY_FILE}
TOKEN=${shQuote(oldToken)} /usr/bin/python3 - <<'PY'
import os, sqlite3
db = sqlite3.connect(${JSON.stringify(DB_FILE)}, timeout=20)
db.execute("update fingerprints set token=?", (os.environ["TOKEN"],))
db.commit()
db.close()
print("token-restored")
PY
echo restore-ok
`);
}
function restartHub() {
  sshRun('set -eu\ndocker restart beszel >/dev/null\ndocker inspect -f "{{.State.Running}}" beszel beszel-agent\n');
}
async function waitHubAndAgent(startedAtMs) {
  const deadline = Date.now() + Number(process.env.BESZEL_HEALTH_TIMEOUT_MS || 120000);
  while (Date.now() < deadline) {
    let httpOk = false;
    try {
      const r = await fetch(process.env.BESZEL_URL || 'https://beszel.offlinenet.io/', { signal: AbortSignal.timeout(8000) });
      httpOk = r.status >= 200 && r.status < 400;
    } catch { /* retry */ }
    let shape = false;
    try {
      const r = spawnSync('ssh', [...sshArgs(), "sudo -n docker inspect -f '{{.Name}} {{.State.Running}} {{.State.StartedAt}}' beszel beszel-agent"], { encoding: 'utf8', timeout: 15000 });
      const rows = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/));
      shape = rows.length >= 2 && rows.every(([, run]) => run === 'true');
    } catch { /* retry */ }
    let ws = false;
    if (shape) {
      try {
        const since = new Date(startedAtMs - 5000).toISOString();
        const out = sshRun(`set -eu\ndocker logs --since ${shQuote(since)} beszel-agent 2>&1 | grep -q 'WebSocket connected' && echo ws-ok || true`);
        ws = /ws-ok/.test(out);
      } catch { /* retry */ }
    }
    if (httpOk && shape && ws) return true;
    await sleep(3000);
  }
  return false;
}

export async function rotate({ stack, updateStack: upd, wait = waitHubAndAgent, install, restore, restart = restartHub, generateToken = () => randomUUID() }) {
  const old = checkState(stack.env);
  if (!old.tokenMatches || !old.keyMatches || old.rows !== 1) throw new Error(`beszel ключи не согласованы: rows=${old.rows} token=${old.tokenMatches} key=${old.keyMatches}`);
  const newToken = generateToken();
  let newKey = '';
  let newEnv = stack.env;
  let attempted = false;
  try {
    attempted = true;
    newKey = install(newToken);
    newEnv = buildEnv(stack.env, newKey, newToken);
    await upd(stack.id, stack.compose, newEnv);
    restart();
    const started = Date.now();
    if (!(await wait(started))) throw new Error('beszel hub/agent health failed');
    const now = checkState(newEnv);
    if (!now.tokenMatches || !now.keyMatches) throw new Error('beszel проверка после ротации не прошла');
    return { ok: true, token: newToken };
  } catch (error) {
    let rollbackOk = false;
    try {
      if (attempted) await upd(stack.id, stack.compose, stack.env);
      restore(old.map.TOKEN);
      restart();
      if (await wait(Date.now())) rollbackOk = true;
    } catch { rollbackOk = false; }
    const err = new Error('beszel rotation failed: ' + (error?.message || error) + (rollbackOk ? '; rollback ok' : '; rollback errors'));
    err.rolledBack = rollbackOk;
    throw err;
  }
}

async function main(argv = process.argv.slice(2)) {
  const mode = argv[0] || '';
  const cfg = apiConfig();
  if (mode === '--plan' || mode === '--check') {
    const stack = await readStack(cfg);
    const st = checkState(stack.env);
    console.log(`beszel: rows=${st.rows} token_matches=${st.tokenMatches} key_matches=${st.keyMatches}; значения не печатались`);
    return st.rows === 1 && st.tokenMatches && st.keyMatches ? 0 : 1;
  }
  if (mode === '--apply') {
    const stack = await readStack(cfg);
    const st = checkState(stack.env);
    if (st.rows !== 1 || !st.tokenMatches || !st.keyMatches) throw new Error('предпроверка beszel не прошла');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-beszel-key-rotate';
    const backupLocal = `/workspace/inbox/backups/${stamp}`;
    const backupHost = `${HOST_BACKUP_ROOT}/${stamp}`;
    fs.mkdirSync(backupLocal, { recursive: true, mode: 0o700 });
    backupHostFiles(backupHost);
    fs.writeFileSync(join(backupLocal, 'beszel.json'), JSON.stringify({ id: stack.id, env: stack.env, compose: stack.compose, backupHost, stamp }, null, 2) + '\n', { mode: 0o600 });
    console.log('бэкап: ' + backupLocal);
    await rotate({
      stack,
      updateStack: (id, compose, env) => updateStack(cfg, id, compose, env),
      install: (token) => installNewKeyAndToken(token, backupHost),
      restore: (token) => restoreOld(backupHost, token),
    });
    console.log('beszel: KEY/TOKEN ротированы, WebSocket/HTTP проверены, значения не печатались');
    return 0;
  }
  if (mode === '--rollback') {
    const dir = resolve(argv[1] || '');
    if (!argv[1]) throw new Error('укажите каталог бэкапа');
    const b = JSON.parse(fs.readFileSync(join(dir, 'beszel.json'), 'utf8'));
    const oldToken = validateEnv(b.env).TOKEN;
    await updateStack(cfg, b.id, b.compose, b.env);
    restoreOld(b.backupHost, oldToken);
    restartHub();
    if (!(await waitHubAndAgent(Date.now()))) throw new Error('beszel health failed after rollback');
    console.log('beszel: откат выполнен: ' + dir);
    return 0;
  }
  throw new Error('использование: --plan|--check|--apply|--rollback <бэкап>');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  main().then((c) => { process.exitCode = c; }).catch((e) => {
    console.error('ошибка: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
