#!/usr/bin/env node
/**
 * @file scripts/plane-minio-rotate.mjs
 * @role Ротация MinIO/AWS-ключей Plane (MINIO_ROOT_USER, MINIO_ROOT_PASSWORD,
 *   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) и удаление литерала
 *   MINIO_ROOT_USER из live-compose.
 *   Бэкап (600) → Portainer stack env/compose → пересоздание MinIO+Plane →
 *   health API + S3 через mc внутри MinIO → авто-откат при ошибке.
 * @invariants Значения секретов не печатаются; старый literal root-user
 *   заменяется на ${MINIO_ROOT_USER}; rollback восстанавливает env/compose.
 * Использование:
 *   node scripts/plane-minio-rotate.mjs --plan
 *   node scripts/plane-minio-rotate.mjs --apply
 *   node scripts/plane-minio-rotate.mjs --rollback <бэкап-каталог>
 */
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export const ENV_KEYS = ['MINIO_ROOT_USER', 'MINIO_ROOT_PASSWORD', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'];
export const BUCKET_RE = /^\s*AWS_S3_BUCKET_NAME:\s*(['"]?)([^'"\s#]+)\1/m;

export function shQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`;
}

/** Заменить литерал MINIO_ROOT_USER на ${MINIO_ROOT_USER}; идемпотентно. */
export function replaceRootUser(compose) {
  const lines = String(compose || '').split('\n');
  let seen = false;
  const out = lines.map((line) => {
    const m = line.match(/^(\s*MINIO_ROOT_USER\s*:\s*)(.*)$/);
    if (!m) return line;
    seen = true;
    if (m[2].trim().startsWith('${MINIO_ROOT_USER')) return line;
    return `${m[1]}\${MINIO_ROOT_USER}`;
  });
  if (!seen) throw new Error('в compose нет MINIO_ROOT_USER');
  return out.join('\n');
}

export function extractBucket(compose) {
  const m = String(compose || '').match(BUCKET_RE);
  if (!m || m[2].startsWith('${')) throw new Error('не найден литеральный AWS_S3_BUCKET_NAME в compose');
  return m[2];
}

export function buildRotatedEnv(env, newUser, newPass) {
  const map = new Map((env || []).map((e) => [e.name, { ...e }]));
  const set = (name, value) => {
    const cur = map.get(name);
    map.set(name, cur ? { ...cur, value } : { name, value });
  };
  set('MINIO_ROOT_USER', newUser);
  set('MINIO_ROOT_PASSWORD', newPass);
  set('AWS_ACCESS_KEY_ID', newUser);
  set('AWS_SECRET_ACCESS_KEY', newPass);
  return [...map.values()];
}

export function inspectPair(env, compose) {
  const map = Object.fromEntries((env || []).map((e) => [e.name, String(e.value ?? '')]));
  const m = String(compose || '').match(/^\s*MINIO_ROOT_USER\s*:\s*(.*)$/m);
  if (!m) throw new Error('в compose нет MINIO_ROOT_USER');
  const val = m[1].trim().replace(/^['"]|['"]$/g, '');
  const literal = !val.startsWith('${');
  const rootUser = literal ? val : map.MINIO_ROOT_USER;
  if (!rootUser) throw new Error('MINIO_ROOT_USER пуст или не задан в env');
  if (!map.MINIO_ROOT_PASSWORD) throw new Error('MINIO_ROOT_PASSWORD не задан в env');
  if (!map.AWS_ACCESS_KEY_ID || !map.AWS_SECRET_ACCESS_KEY) throw new Error('AWS-ключи не заданы в env');
  const userOk = map.AWS_ACCESS_KEY_ID === rootUser;
  const passOk = map.AWS_SECRET_ACCESS_KEY === map.MINIO_ROOT_PASSWORD;
  const envUserOk = literal || map.MINIO_ROOT_USER === map.AWS_ACCESS_KEY_ID;
  if (!userOk || !passOk || !envUserOk) {
    throw new Error(`ключи не согласованы: userOk=${userOk} passOk=${passOk} envUserOk=${envUserOk}`);
  }
  return { literal, user: rootUser, pass: map.MINIO_ROOT_PASSWORD, bucket: extractBucket(compose) };
}

export function buildS3CheckScript(bucket) {
  return `#!/bin/sh
set -eu
BUCKET=${shQuote(bucket)}
export MC_HOST_local="http://\${MINIO_ROOT_USER}:\${MINIO_ROOT_PASSWORD}@127.0.0.1:9000"
mc ls "local/\${BUCKET}" >/dev/null
echo s3-ok
`;
}

function sshArgs() {
  return [
    '-i', process.env.PLANE_SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum',
    '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=10', '-p', String(process.env.PLANE_SSH_PORT || '2222'),
    `${process.env.PLANE_SSH_USER || 'agent'}@${process.env.PLANE_SSH_HOST || '82.23.177.216'}`,
  ];
}
function sshRun(input, timeout = 120000) {
  const r = spawnSync('ssh', [...sshArgs(), 'sudo -n bash -s'], { input, encoding: 'utf8', timeout });
  if (r.error) throw new Error('ssh error');
  if (r.status !== 0) throw new Error('ssh exit ' + r.status);
  return String(r.stdout || '').trim();
}
function runIn(container, script, timeout = 120000) {
  const r = spawnSync('ssh', [...sshArgs(), `sudo -n docker exec -i ${container} sh -s`], { input: script, encoding: 'utf8', timeout });
  if (r.error) throw new Error(`container ${container}: ssh error`);
  if (r.status !== 0) throw new Error(`container ${container}: exit ${r.status}`);
  return String(r.stdout || '').trim();
}
export function verifyS3(run = runIn, bucket) {
  const out = run('plane-plane-minio-1', buildS3CheckScript(bucket));
  if (!/s3-ok/.test(out)) throw new Error('S3 check failed');
  return true;
}

function apiConfig() {
  const base = (process.env.PORTAINER_URL || 'https://infra.offlinenet.io').replace(/\/+$/, '');
  const endpoint = String(process.env.PORTAINER_ENDPOINT || '3');
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
  const token = fs.readFileSync(tokenFile, 'utf8').trim();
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
async function readPlaneStack(cfg) {
  const stacks = (await api(cfg, '/api/stacks')).filter((s) => Number(s.EndpointId) === Number(cfg.endpoint));
  const stack = stacks.find((s) => s.Name === (process.env.PLANE_STACK || 'plane'));
  if (!stack) throw new Error('stack plane not found');
  const detail = await api(cfg, `/api/stacks/${stack.Id}`);
  const file = await api(cfg, `/api/stacks/${stack.Id}/file`);
  const compose = typeof file === 'string' ? file : (file?.StackFileContent || '');
  return { id: stack.Id, env: Array.isArray(detail.Env) ? detail.Env : [], compose };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let deployStartedAt = 0;
async function updateStack(cfg, id, compose, env) {
  deployStartedAt = Date.now();
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await api(cfg, `/api/stacks/${id}?endpointId=${cfg.endpoint}`, {
        method: 'PUT',
        body: JSON.stringify({ stackFileContent: compose, env, prune: false }),
      });
      return;
    } catch (error) {
      lastErr = error;
      if (attempt < 5) await sleep(5000);
    }
  }
  throw lastErr;
}
async function healthOk() {
  const url = process.env.PLANE_URL || 'https://plane.offlinenet.io/api/instances/';
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    return (res.status >= 200 && res.status < 400) || res.status === 401 || res.status === 403;
  } catch { return false; }
}
async function waitHealthy() {
  const timeoutMs = Number(process.env.PLANE_HEALTH_TIMEOUT_MS || 180000);
  const started = deployStartedAt || Date.now();
  const deadline = Date.now() + timeoutMs;
  let stable = 0;
  while (Date.now() < deadline) {
    const apiOk = await healthOk();
    let fresh = false;
    const r = spawnSync('ssh', [...sshArgs(), "sudo -n docker inspect -f '{{.Name}} {{.State.Running}} {{.State.StartedAt}}' plane-plane-db-1 plane-plane-mq-1 plane-plane-minio-1 plane-api-1 plane-worker-1"], { encoding: 'utf8', timeout: 15000 });
    if (r.status === 0) {
      const rows = String(r.stdout || '').trim().split('\n').filter(Boolean).map((line) => line.trim().split(/\s+/));
      const freshNames = new Set(['plane-plane-minio-1', 'plane-api-1', 'plane-worker-1']);
      fresh = rows.length >= 5 && rows.every(([name, run, ts]) => {
        if (run !== 'true') return false;
        if (!freshNames.has(name)) return true;
        const t = Date.parse(ts);
        return Number.isFinite(t) && t >= started - 15000;
      });
    }
    if (apiOk && fresh) {
      stable += 1;
      if (stable >= 2) return true;
    } else stable = 0;
    await sleep(3000);
  }
  return false;
}
function writeBackup(root, data) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const dir = join(root, `${stamp}-plane-minio-rotate`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(join(dir, 'plane.json'), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  return dir;
}

export async function rotate({ stack, updateStack: upd = updateStack, waitHealthy: wait = waitHealthy, verify = verifyS3, generate = () => ({ user: 'plane' + randomBytes(8).toString('hex'), pass: randomBytes(24).toString('hex') }) } = {}) {
  const pair = inspectPair(stack.env, stack.compose);
  const next = generate();
  const newEnv = buildRotatedEnv(stack.env, next.user, next.pass);
  const newCompose = replaceRootUser(stack.compose);
  let attempted = false;
  try {
    attempted = true;
    await upd(stack.id, newCompose, newEnv);
    if (!(await wait())) throw new Error('health check failed');
    verify(undefined, pair.bucket);
    return { ok: true, userKey: 'MINIO_ROOT_USER/AWS_ACCESS_KEY_ID', passKey: 'MINIO_ROOT_PASSWORD/AWS_SECRET_ACCESS_KEY' };
  } catch (error) {
    let rollbackOk = false;
    try {
      if (attempted) await upd(stack.id, stack.compose, stack.env);
      if (!(await wait())) throw new Error('health failed');
      verify(undefined, pair.bucket);
      rollbackOk = true;
    } catch { rollbackOk = false; }
    const err = new Error('minio rotation failed: ' + (error?.message || error) + (rollbackOk ? '; rollback ok' : '; rollback errors'));
    err.rolledBack = rollbackOk;
    throw err;
  }
}

async function main(argv = process.argv.slice(2)) {
  const mode = argv[0] || '';
  const cfg = apiConfig();
  const backupRoot = process.env.PLANE_BACKUP_ROOT || '/workspace/inbox/backups';
  if (mode === '--plan' || mode === '--check') {
    const stack = await readPlaneStack(cfg);
    const pair = inspectPair(stack.env, stack.compose);
    console.log(`plane-minio: план — literal=${pair.literal}; ключи согласованы; bucket найден; значения не печатались`);
    return 0;
  }
  if (mode === '--apply') {
    const stack = await readPlaneStack(cfg);
    const pair = inspectPair(stack.env, stack.compose);
    const backup = writeBackup(backupRoot, { id: stack.id, env: stack.env, compose: stack.compose, bucket: pair.bucket });
    console.log('бэкап: ' + backup);
    const res = await rotate({ stack, updateStack: (id, compose, env) => updateStack(cfg, id, compose, env) });
    console.log('plane-minio: ключи ротированы; S3 и API проверены; literal заменён на ${MINIO_ROOT_USER}');
    console.log(`ротировано: ${res.userKey}, ${res.passKey}`);
    return 0;
  }
  if (mode === '--rollback') {
    const dir = resolve(argv[1] || '');
    if (!argv[1]) throw new Error('укажите каталог бэкапа');
    const b = JSON.parse(fs.readFileSync(join(dir, 'plane.json'), 'utf8'));
    await updateStack(cfg, b.id, b.compose, b.env);
    if (!(await waitHealthy())) throw new Error('health failed after rollback');
    verifyS3(undefined, b.bucket);
    console.log('plane-minio: откат выполнен, S3 и API проверены: ' + dir);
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
