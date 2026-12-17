#!/usr/bin/env node
/**
 * @file scripts/plane-secrets-rotate.mjs
 * @role Понятная ротация секретов Plane: POSTGRES_PASSWORD и RABBITMQ_DEFAULT_PASS.
 *   Бэкап (600) → смена пароля в живой БД/брокере → смена Portainer Env → проверка → авто-откат.
 *   MinIO/AWS-ключи и beszel KEY/TOKEN сюда не входят: они требуют отдельного плана (см. docs).
 * @exports ENV_KEYS, buildPostgresChangeScript, buildRabbitChangeScript, planRotation, rotatePlane, rollbackBackup
 * @invariants Значения секретов не печатаются; при ошибке — откат паролей и env; бэкап пишется с правами 600.
 * Использование:
 *   node scripts/plane-secrets-rotate.mjs --plan
 *   node scripts/plane-secrets-rotate.mjs --apply [--keys postgres,rabbitmq]
 *   node scripts/plane-secrets-rotate.mjs --rollback <бэкап-каталог>
 */
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export const ENV_KEYS = { postgres: 'POSTGRES_PASSWORD', rabbitmq: 'RABBITMQ_DEFAULT_PASS' }
export const SUPPORTED = Object.keys(ENV_KEYS)
export const CONTAINERS = { postgres: 'plane-plane-db-1', rabbitmq: 'plane-plane-mq-1' }

/** Экранирование значения для строки shell в одинарных кавычках. */
export function shQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`
}

export function shSqlLiteral(value) {
  return `'${String(value ?? '').replace(/'/g, "''")}'`
}

/** ALTER USER ... PASSWORD без попадания значения в argv/логи (через stdin psql). */
export function buildPostgresChangeScript(oldPassword, newPassword) {
  return `#!/bin/sh
set -eu
OLD=${shQuote(oldPassword)}
NEW=${shQuote(newPassword)}
PWLIT=${shQuote(shSqlLiteral(newPassword))}
U="$POSTGRES_USER"; D="$POSTGRES_DB"
SQL="ALTER USER \\"$U\\" WITH PASSWORD $PWLIT;"
printf '%s\\n' "$SQL" | PGPASSWORD="$OLD" psql -h 127.0.0.1 -U "$U" -d "$D" -v ON_ERROR_STOP=1 -q
PGPASSWORD="$NEW" psql -h 127.0.0.1 -U "$U" -d "$D" -tAc 'select 1' >/dev/null
echo db-rotate-ok
`
}

export function buildPostgresVerifyScript(password) {
  return `#!/bin/sh
set -eu
PW=${shQuote(password)}
H="\${PGHOST:-127.0.0.1}"
PGPASSWORD="$PW" psql -h "$H" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc 'select 1' | grep -qx 1
echo db-verify-ok
`
}

export function buildRabbitChangeScript(newPassword) {
  return `#!/bin/sh
set -eu
NEW=${shQuote(newPassword)}
U="$RABBITMQ_DEFAULT_USER"
rabbitmqctl change_password "$U" "$NEW" >/dev/null
rabbitmqctl authenticate_user "$U" "$NEW" >/dev/null
echo mq-rotate-ok
`
}

export function buildRabbitVerifyScript(password) {
  return `#!/bin/sh
set -eu
PW=${shQuote(password)}
rabbitmqctl authenticate_user "$RABBITMQ_DEFAULT_USER" "$PW" >/dev/null
echo mq-verify-ok
`
}

function findEnv(env, key) {
  return (env || []).find((e) => e && e.name === key)
}

export function planRotation(stack, keys = SUPPORTED) {
  const env = Array.isArray(stack?.env) ? stack.env : []
  const present = keys.filter((k) => ENV_KEYS[k] && String(findEnv(env, ENV_KEYS[k])?.value ?? '') !== '').map((k) => ENV_KEYS[k])
  const missing = keys.filter((k) => !ENV_KEYS[k] || String(findEnv(env, ENV_KEYS[k])?.value ?? '') === '').map((k) => ENV_KEYS[k] || k)
  return { keys, present, missing }
}

function normalizeKeys(keys) {
  const list = Array.isArray(keys) ? keys : SUPPORTED
  for (const k of list) if (!SUPPORTED.includes(k)) throw new Error('unsupported key: ' + k)
  return [...new Set(list)]
}

export async function rotatePlane({
  stack,
  updateStack,
  runContainer,
  waitHealthy,
  generate = () => randomBytes(24).toString('hex'),
  keys = SUPPORTED,
}) {
  const list = normalizeKeys(keys)
  const env = (Array.isArray(stack?.env) ? stack.env : []).map((e) => ({ ...e }))
  const plan = planRotation({ env }, list)
  if (plan.missing.length) throw new Error('env key missing: ' + plan.missing.join(','))
  const old = {}
  for (const k of list) old[k] = String(findEnv(env, ENV_KEYS[k]).value ?? '')
  const next = {}
  for (const k of list) next[k] = String(generate(k))

  const envWith = (vals) => env.map((e) => {
    for (const k of list) if (e.name === ENV_KEYS[k]) return { ...e, value: vals[k] }
    return { ...e }
  })

  let postgresChanged = false
  let rabbitChanged = false
  let stackAttempted = false

  const rollback = async () => {
    const errors = []
    if (postgresChanged) {
      try { await runContainer(CONTAINERS.postgres, buildPostgresChangeScript(next.postgres, old.postgres)) } catch { errors.push('postgres') }
    }
    if (rabbitChanged) {
      try { await runContainer(CONTAINERS.rabbitmq, buildRabbitChangeScript(old.rabbitmq)) } catch { errors.push('rabbitmq') }
    }
    if (stackAttempted) {
      try { await updateStack(stack.id, stack.compose, env) } catch { errors.push('stack-env') }
    }
    try { await waitHealthy() } catch { errors.push('health') }
    return errors
  }

  try {
    if (list.includes('postgres')) {
      postgresChanged = true
      await runContainer(CONTAINERS.postgres, buildPostgresChangeScript(old.postgres, next.postgres))
    }
    if (list.includes('rabbitmq')) {
      rabbitChanged = true
      await runContainer(CONTAINERS.rabbitmq, buildRabbitChangeScript(next.rabbitmq))
    }
    stackAttempted = true
    await updateStack(stack.id, stack.compose, envWith(next))
    if (!(await waitHealthy())) throw new Error('plane health check failed')
    if (list.includes('postgres')) await runContainer(CONTAINERS.postgres, buildPostgresVerifyScript(next.postgres))
    if (list.includes('rabbitmq')) await runContainer(CONTAINERS.rabbitmq, buildRabbitVerifyScript(next.rabbitmq))
    return { ok: true, rotated: list, envKeys: list.map((k) => ENV_KEYS[k]) }
  } catch (error) {
    const rollbackErrors = await rollback()
    const err = new Error('rotation failed: ' + (error?.message || error) + (rollbackErrors.length ? '; rollback errors: ' + rollbackErrors.join(',') : '; rollback ok'))
    err.rolledBack = rollbackErrors.length === 0
    throw err
  }
}

export async function rollbackBackup({
  backup,
  stack,
  updateStack,
  runContainer,
  waitHealthy,
  keys = SUPPORTED,
}) {
  const list = normalizeKeys(keys)
  const oldEnv = Array.isArray(backup?.env) ? backup.env : []
  const curEnv = Array.isArray(stack?.env) ? stack.env : []
  for (const k of list) {
    if (!findEnv(oldEnv, ENV_KEYS[k])) throw new Error('backup env key missing: ' + ENV_KEYS[k])
    if (!findEnv(curEnv, ENV_KEYS[k])) throw new Error('current env key missing: ' + ENV_KEYS[k])
  }
  const oldPw = Object.fromEntries(list.map((k) => [k, String(findEnv(oldEnv, ENV_KEYS[k]).value ?? '')]))
  const curPw = Object.fromEntries(list.map((k) => [k, String(findEnv(curEnv, ENV_KEYS[k]).value ?? '')]))

  if (list.includes('postgres') && curPw.postgres !== oldPw.postgres) {
    await runContainer(CONTAINERS.postgres, buildPostgresChangeScript(curPw.postgres, oldPw.postgres))
  }
  if (list.includes('rabbitmq')) {
    await runContainer(CONTAINERS.rabbitmq, buildRabbitChangeScript(oldPw.rabbitmq))
  }
  await updateStack(backup.id ?? stack.id, backup.compose, oldEnv)
  if (!(await waitHealthy())) throw new Error('plane health check failed after rollback')
  if (list.includes('postgres')) await runContainer(CONTAINERS.postgres, buildPostgresVerifyScript(oldPw.postgres))
  if (list.includes('rabbitmq')) await runContainer(CONTAINERS.rabbitmq, buildRabbitVerifyScript(oldPw.rabbitmq))
  return { ok: true, restored: list }
}

function apiConfig() {
  const base = (process.env.PORTAINER_URL || 'https://infra.offlinenet.io').replace(/\/+$/, '')
  const endpoint = String(process.env.PORTAINER_ENDPOINT || '3')
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  const token = fs.readFileSync(tokenFile, 'utf8').trim()
  return { base, endpoint, token }
}

async function api(cfg, path, opts = {}) {
  const res = await fetch(cfg.base + path, {
    ...opts,
    headers: { 'X-API-Key': cfg.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(60000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path} -> ${res.status}`)
  try { return JSON.parse(text) } catch { return text }
}

async function readPlaneStack(cfg) {
  const stacks = (await api(cfg, '/api/stacks')).filter((s) => Number(s.EndpointId) === Number(cfg.endpoint))
  const stack = stacks.find((s) => s.Name === (process.env.PLANE_STACK || 'plane'))
  if (!stack) throw new Error('stack plane not found')
  const detail = await api(cfg, `/api/stacks/${stack.Id}`)
  const env = Array.isArray(detail?.Env) ? detail.Env : []
  const file = await api(cfg, `/api/stacks/${stack.Id}/file`)
  const compose = typeof file === 'string' ? file : (file?.StackFileContent || '')
  return { id: stack.Id, env, compose }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

let deployStartedAt = 0

async function updateStack(cfg, id, compose, env) {
  deployStartedAt = Date.now()
  let lastErr
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await api(cfg, `/api/stacks/${id}?endpointId=${cfg.endpoint}`, {
        method: 'PUT',
        body: JSON.stringify({ stackFileContent: compose, env, prune: false }),
      })
      return
    } catch (error) {
      lastErr = error
      if (attempt < 5) await sleep(5000)
    }
  }
  throw lastErr
}

function sshArgs() {
  return [
    '-i', process.env.PLANE_SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum',
    '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=10', '-p', String(process.env.PLANE_SSH_PORT || '2222'),
    `${process.env.PLANE_SSH_USER || 'agent'}@${process.env.PLANE_SSH_HOST || '82.23.177.216'}`,
  ]
}

function runContainer(container, script) {
  return new Promise((resolvePromise, reject) => {
    const remote = `sudo -n docker exec -i ${container} sh -s`
    const r = spawnSync('ssh', [...sshArgs(), remote], { input: script, encoding: 'utf8', timeout: 120000 })
    if (r.error) return reject(new Error(`container ${container}: ssh error`))
    if (r.status !== 0) return reject(new Error(`container ${container}: exit ${r.status}`))
    resolvePromise(String(r.stdout || '').trim())
  })
}

async function waitHealthy() {
  const url = process.env.PLANE_URL || 'https://plane.offlinenet.io/api/instances/';
  const timeoutMs = Number(process.env.PLANE_HEALTH_TIMEOUT_MS || 180000);
  const started = deployStartedAt || Date.now();
  const deadline = Date.now() + timeoutMs;
  let stable = 0;
  while (Date.now() < deadline) {
    let apiOk = false;
    try {
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      apiOk = (res.status >= 200 && res.status < 400) || res.status === 401 || res.status === 403;
    } catch { /* retry */ }
    let fresh = false;
    const r = spawnSync('ssh', [...sshArgs(), "sudo -n docker inspect -f '{{.Name}} {{.State.Running}} {{.State.StartedAt}}' plane-plane-db-1 plane-plane-mq-1 plane-api-1 plane-worker-1"], { encoding: 'utf8', timeout: 15000 });
    if (r.status === 0) {
      const rows = String(r.stdout || '').trim().split('\n').filter(Boolean).map((line) => line.trim().split(/\s+/));
      fresh = rows.length >= 4 && rows.every(([, run, ts]) => {
        const t = Date.parse(ts);
        return run === 'true' && Number.isFinite(t) && t >= started - 15000;
      });
    }
    if (apiOk && fresh) {
      stable += 1;
      if (stable >= 2) return true;
    } else {
      stable = 0;
    }
    await sleep(3000);
  }
  return false;
}

function writeBackup(root, data) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const dir = join(root, `${stamp}-plane-rotate`)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(join(dir, 'plane.json'), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  return dir
}

async function main(argv = process.argv.slice(2)) {
  const mode = argv[0] || ''
  const keysArg = argv.includes('--keys') ? argv[argv.indexOf('--keys') + 1] : ''
  const keys = keysArg ? keysArg.split(',').map((s) => s.trim()).filter(Boolean) : SUPPORTED
  const cfg = apiConfig()
  const backupRoot = process.env.PLANE_BACKUP_ROOT || '/workspace/inbox/backups'

  if (mode === '--plan') {
    const stack = await readPlaneStack(cfg)
    const p = planRotation(stack, keys)
    console.log(`plane: план — ключи ${keys.map((k) => ENV_KEYS[k] || k).join(', ')}; найдены: ${p.present.join(', ') || 'нет'}; отсутствуют: ${p.missing.join(', ') || 'нет'}; значения не изменялись`)
    return p.missing.length ? 1 : 0
  }

  if (mode === '--rollback') {
    const dir = resolve(argv[1] || '')
    if (!argv[1]) throw new Error('укажите каталог бэкапа')
    const backup = JSON.parse(fs.readFileSync(join(dir, 'plane.json'), 'utf8'))
    const stack = await readPlaneStack(cfg)
    const r = await rollbackBackup({
      backup, stack,
      updateStack: (id, compose, env) => updateStack(cfg, id, compose, env),
      runContainer,
      waitHealthy,
      keys: backup.keys || SUPPORTED,
    })
    console.log(`rollback plane: восстановлены ${r.restored.map((k) => ENV_KEYS[k]).join(', ')}; значения не печатались`)
    return 0
  }

  if (mode === '--apply') {
    const stack = await readPlaneStack(cfg)
    const p = planRotation(stack, keys)
    if (p.missing.length) throw new Error('env key missing: ' + p.missing.join(','))
    const dir = writeBackup(backupRoot, { id: stack.id, env: stack.env, compose: stack.compose, keys })
    console.log('бэкап: ' + dir)
    try {
      const r = await rotatePlane({
        stack,
        updateStack: (id, compose, env) => updateStack(cfg, id, compose, env),
        runContainer,
        waitHealthy,
        keys,
      })
      console.log(`plane: ротированы ${r.envKeys.join(', ')}; значения не печатались; проверка пройдена; бэкап ${dir}`)
      return 0
    } catch (error) {
      console.error('plane-secrets-rotate: ' + error.message)
      return 1
    }
  }

  console.log('использование: --plan | --apply [--keys postgres,rabbitmq] | --rollback <бэкап-каталог>')
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error('plane-secrets-rotate: ' + (error?.message || error))
    process.exit(1)
  })
}
