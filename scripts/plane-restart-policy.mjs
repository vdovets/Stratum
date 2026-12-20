#!/usr/bin/env node
/**
 * @file scripts/plane-restart-policy.mjs
 * @role Возвращает политику `restart: unless-stopped` всем сервисам стека Plane
 *   (repo и live Portainer) и проверяет её по контейнерам; без печати значений секретов.
 * @exports parseServices, ensureRestartPolicy
 * @invariants Бэкап 600 → проверка состава сервисов → Portainer PUT (повторы) →
 *   ожидание свежих контейнеров/API → проверка политики; при ошибке — авто-откат.
 * Использование:
 *   node scripts/plane-restart-policy.mjs --plan
 *   node scripts/plane-restart-policy.mjs --apply
 *   node scripts/plane-restart-policy.mjs --rollback <бэкап-каталог>
 */
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export function parseServices(text) {
  const lines = String(text || '').split('\n')
  const out = []
  let inServices = false
  let cur = null
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (/^services:\s*$/.test(line)) { inServices = true; continue }
    if (!inServices) continue
    if (/^\S/.test(line) && !/^\s*#/.test(line)) { inServices = false; continue }
    const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line)
    if (m) {
      if (cur) cur.end = i
      cur = { name: m[1], start: i, end: lines.length, restart: null }
      out.push(cur)
      continue
    }
    if (cur) {
      const r = /^\s+restart:\s*(\S+)/.exec(line)
      if (r) cur.restart = r[1].replace(/^["']|["']$/g, '')
    }
  }
  return out
}

/** Добавляет/заменяет `restart: unless-stopped` у каждого сервиса; идемпотентно. */
export function ensureRestartPolicy(text, policy = 'unless-stopped') {
  const lines = String(text || '').split('\n')
  const services = parseServices(text)
  if (!services.length) throw new Error('services not found')
  const changed = []
  // Правки с конца, чтобы не сбивать индексы
  for (const svc of [...services].reverse()) {
    const block = lines.slice(svc.start, svc.end)
    const restartIdx = block.findIndex((l) => /^\s+restart:\s*\S+/.test(l))
    if (restartIdx >= 0) {
      if (svc.restart === policy) continue
      const indent = /^(\s+)/.exec(block[restartIdx])[1]
      lines[svc.start + restartIdx] = `${indent}restart: ${policy}`
      changed.push({ name: svc.name, action: 'replace', from: svc.restart })
    } else {
      lines.splice(svc.start + 1, 0, `    restart: ${policy}`)
      changed.push({ name: svc.name, action: 'add' })
    }
  }
  return { text: lines.join('\n'), changed, services: services.map((s) => s.name) }
}

function apiConfig() {
  return {
    base: (process.env.PORTAINER_URL || 'https://infra.offlinenet.io').replace(/\/+$/, ''),
    endpoint: String(process.env.PORTAINER_ENDPOINT || '3'),
    token: fs.readFileSync(process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token', 'utf8').trim(),
  }
}

async function api(cfg, path, opts = {}) {
  const res = await fetch(cfg.base + path, {
    ...opts,
    headers: { 'X-API-Key': cfg.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(60000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path} -> ${res.status}`)
  return text ? JSON.parse(text) : null
}

async function readPlaneStack(cfg) {
  const stacks = (await api(cfg, '/api/stacks')).filter((s) => Number(s.EndpointId) === Number(cfg.endpoint))
  const stack = stacks.find((s) => s.Name === (process.env.PLANE_STACK || 'plane'))
  if (!stack) throw new Error('stack plane not found')
  const detail = await api(cfg, `/api/stacks/${stack.Id}`)
  const file = await api(cfg, `/api/stacks/${stack.Id}/file`)
  return {
    id: stack.Id,
    env: Array.isArray(detail?.Env) ? detail.Env : [],
    compose: file?.StackFileContent || '',
  }
}

function sshArgs() {
  return [
    '-i', process.env.PLANE_SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum',
    '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=10', '-p', String(process.env.PLANE_SSH_PORT || '2222'),
    `${process.env.PLANE_SSH_USER || 'agent'}@${process.env.PLANE_SSH_HOST || '82.23.177.216'}`,
  ]
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

let deployStartedAt = 0

async function updateStack(cfg, id, compose, env) {
  deployStartedAt = Date.now()
  let lastErr
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await api(cfg, `/api/stacks/${id}?endpointId=${cfg.endpoint}`, {
        method: 'PUT', body: JSON.stringify({ stackFileContent: compose, env, prune: false }),
      })
      return
    } catch (error) {
      lastErr = error
      if (attempt < 5) await sleep(5000)
    }
  }
  throw lastErr
}

function inspectPlaneContainers() {
  const remote = "sudo -n bash -s"
  const script = "ids=$(docker ps -aq --filter label=com.docker.compose.project=plane); if [ -z \"$ids\" ]; then echo EMPTY; exit 0; fi; docker inspect -f '{{.Name}} {{.State.Running}} {{.HostConfig.RestartPolicy.Name}} {{.State.StartedAt}}' $ids\n"
  const r = spawnSync('ssh', [...sshArgs(), remote], { input: script, encoding: 'utf8', timeout: 20000 })
  if (r.status !== 0) return null
  const rows = String(r.stdout || '').split('\n').filter(Boolean)
  if (rows[0] === 'EMPTY') return []
  return rows.map((line) => {
    const [name, running, policy, ...ts] = line.trim().split(/\s+/)
    return { name: name.replace(/^\//, ''), running: running === 'true', policy, startedAt: ts.join(' ') }
  })
}

async function apiReachable() {
  try {
    const res = await fetch(process.env.PLANE_URL || 'https://plane.offlinenet.io/api/instances/', {
      redirect: 'manual', signal: AbortSignal.timeout(10000),
    })
    return (res.status >= 200 && res.status < 400) || res.status === 401 || res.status === 403
  } catch { return false }
}

async function waitReady({ expectedCount, requirePolicy }) {
  const deadline = Date.now() + Number(process.env.PLANE_HEALTH_TIMEOUT_MS || 240000)
  const started = deployStartedAt || Date.now()
  let stable = 0
  while (Date.now() < deadline) {
    const rows = inspectPlaneContainers()
    const fresh = Array.isArray(rows) && rows.length >= expectedCount && rows.every((r) => {
      const t = Date.parse(r.startedAt)
      return r.running && Number.isFinite(t) && t >= started - 15000 && (!requirePolicy || r.policy === 'unless-stopped')
    })
    if (fresh && (await apiReachable())) {
      stable += 1
      if (stable >= 2) return { ok: true, rows }
    } else stable = 0
    await sleep(4000)
  }
  return { ok: false, rows: inspectPlaneContainers() || [] }
}

function writeBackup(root, data) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const dir = join(root, `${stamp}-plane-restart`)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(join(dir, 'plane.json'), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  return dir
}

async function main(argv = process.argv.slice(2)) {
  const mode = argv[0] || ''
  const cfg = apiConfig()
  const backupRoot = process.env.PLANE_BACKUP_ROOT || '/workspace/inbox/backups'

  if (mode === '--plan') {
    const repoPath = process.env.PLANE_REPO_COMPOSE || 'infra/plane/docker-compose.yml'
    const repo = fs.readFileSync(repoPath, 'utf8')
    const repoMissing = parseServices(repo).filter((s) => s.restart !== 'unless-stopped').map((s) => s.name)
    const stack = await readPlaneStack(cfg)
    const liveServices = parseServices(stack.compose)
    const liveMissing = liveServices.filter((s) => s.restart !== 'unless-stopped').map((s) => s.name)
    const ens = ensureRestartPolicy(stack.compose)
    console.log(`plane restart: repo сервисов=${parseServices(repo).length}, без политики: ${repoMissing.join(',') || 'нет'}; live сервисов=${liveServices.length}, без политики: ${liveMissing.join(',') || 'нет'}; изменится: ${ens.changed.map((c) => c.name).join(',') || 'ничего'}; значения не выводятся`)
    return 0
  }

  if (mode === '--rollback') {
    const dir = resolve(argv[1] || '')
    if (!argv[1]) throw new Error('укажите каталог бэкапа')
    const backup = JSON.parse(fs.readFileSync(join(dir, 'plane.json'), 'utf8'))
    const stack = await readPlaneStack(cfg)
    const expectedCount = parseServices(backup.compose).length
    await updateStack(cfg, stack.id, backup.compose, backup.env)
    const ready = await waitReady({ expectedCount, requirePolicy: false })
    console.log(ready.ok ? `rollback plane restart: восстановлен compose (${expectedCount} сервисов), API доступен` : 'rollback plane restart: compose возвращён, но готовность не подтверждена')
    return ready.ok ? 0 : 1
  }

  if (mode === '--apply') {
    const stack = await readPlaneStack(cfg)
    const expectedCount = parseServices(stack.compose).length
    const ens = ensureRestartPolicy(stack.compose)
    if (!ens.changed.length) {
      const ready = await waitReady({ expectedCount, requirePolicy: true })
      console.log(ready.ok ? 'plane restart: политика уже применена, все контейнеры unless-stopped' : 'plane restart: политика уже в compose, но готовность/политика не подтверждены')
      return ready.ok ? 0 : 1
    }
    const dir = writeBackup(backupRoot, { id: stack.id, env: stack.env, compose: stack.compose, services: ens.services })
    console.log('бэкап: ' + dir)
    try {
      await updateStack(cfg, stack.id, ens.text, stack.env)
      const ready = await waitReady({ expectedCount, requirePolicy: true })
      if (!ready.ok) throw new Error('containers/API not ready after restart policy apply')
      console.log(`plane restart: unless-stopped применён к ${ens.changed.length} сервисам (${ens.services.length} контейнеров), API доступен; бэкап ${dir}`)
      return 0
    } catch (error) {
      console.error('plane-restart-policy: ' + error.message + '; выполняю откат')
      try {
        await updateStack(cfg, stack.id, stack.compose, stack.env)
        const ready = await waitReady({ expectedCount, requirePolicy: false })
        console.error(ready.ok ? 'откат: исходный compose применён, API доступен' : 'откат: compose применён, готовность не подтверждена; бэкап ' + dir)
      } catch (e) {
        console.error('откат не удался: ' + e.message + '; восстановите вручную из ' + dir)
      }
      return 1
    }
  }

  console.log('использование: --plan | --apply | --rollback <бэкап-каталог>')
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error('plane-restart-policy: ' + (error?.message || error))
    process.exit(1)
  })
}
