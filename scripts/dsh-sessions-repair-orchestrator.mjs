#!/usr/bin/env node
/**
 * @file scripts/dsh-sessions-repair-orchestrator.mjs
 * @role Одноразовый оркестратор ремонта реестра DSH из временного контейнера:
 *       stop dsh (Portainer Docker API) → repair при остановленном DSH → start dsh →
 *       дослать промт в сессию после подъёма → самоликвидация контейнера.
 *       Запускается в одноразовом контейнере (mounts: workspace, dsh home, secrets).
 */
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const base = process.env.PORTAINER_DOCKER_API || 'https://infra.offlinenet.io/api/endpoints/3/docker'
const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
const token = readFileSync(tokenFile, 'utf8').trim()
const logFile = '/workspace/var/sessions-repair-orchestrator.log'
const resultFile = '/workspace/var/sessions-repair-result.json'
const promptCfg = '/workspace/var/sessions-repair-prompt.json'

function log(...args) { appendFileSync(logFile, `${new Date().toISOString()} ${args.join(' ')}\n`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function api(path, opts = {}) {
  const res = await fetch(`${base}${path}`, {
    ...opts,
    headers: { 'X-API-Key': token, ...(opts.body === undefined ? {} : { 'content-type': 'application/json' }), ...(opts.headers || {}) },
  })
  const text = await res.text()
  return { status: res.status, text }
}

async function running() {
  try {
    const r = await api('/containers/dsh/json')
    if (r.status !== 200) return false
    const j = JSON.parse(r.text)
    return j.State?.Running === true
  } catch { return false }
}

async function waitFor(state, attempts = 40, delay = 2000) {
  for (let i = 0; i < attempts; i += 1) {
    if ((await running()) === state) return true
    await sleep(delay)
  }
  return false
}

function latestBackup() {
  const root = '/workspace/inbox/backups'
  try {
    const dirs = readdirSync(root).filter(n => n.endsWith('-dsh-sessions-repair')).sort()
    return dirs.length ? join(root, dirs[dirs.length - 1]) : ''
  } catch { return '' }
}

async function main() {
  log('start host=' + readFileSync('/etc/hostname', 'utf8').trim())
  if (!(await running())) { log('dsh не запущен — ждём/выход'); return }
  log('stopping dsh')
  const stop = await api('/containers/dsh/stop?t=30', { method: 'POST' })
  log('stop status', stop.status)
  if (!(await waitFor(false))) throw new Error('dsh не остановился')
  log('dsh stopped')
  const rep = spawnSync(process.execPath, ['/workspace/scripts/dsh-sessions-repair.mjs', '--apply', '--root', '/workspace'], { encoding: 'utf8', timeout: 600000 })
  log('repair exit', rep.status)
  log('repair stdout', (rep.stdout || '').trim().slice(0, 4000))
  log('repair stderr', (rep.stderr || '').trim().slice(0, 4000))
  const ok = rep.status === 0 && existsSync(resultFile)
  if (!ok) {
    const bak = latestBackup()
    log('repair failed; backup=', bak)
    if (bak) {
      const rb = spawnSync(process.execPath, ['/workspace/scripts/dsh-sessions-repair.mjs', '--rollback', bak], { encoding: 'utf8', timeout: 120000 })
      log('rollback exit', rb.status, (rb.stdout || '').trim().slice(0, 1000), (rb.stderr || '').trim().slice(0, 1000))
    }
  }
  log('starting dsh')
  const start = await api('/containers/dsh/start', { method: 'POST' })
  log('start status', start.status)
  if (!(await waitFor(true, 60, 2000))) throw new Error('dsh не поднялся')
  log('dsh running')
  if (ok && existsSync(promptCfg)) {
    log('starting prompt waiter')
    let dshBase = ''
    try {
      const info = await api('/containers/dsh/json')
      const j = JSON.parse(info.text)
      const nets = j.NetworkSettings?.Networks || {}
      const ip = Object.values(nets).map(n => n?.IPAddress).find(Boolean) || ''
      if (ip) dshBase = `http://${ip}:3080`
    } catch {}
    log('dsh base', dshBase)
    const pw = spawnSync(process.execPath, ['/workspace/scripts/dsh-sessions-repair-prompt.mjs', promptCfg], { encoding: 'utf8', timeout: 900000, env: { ...process.env, ...(dshBase ? { DSH_BASE_URL: dshBase } : {}) } })
    log('prompt waiter exit', pw.status, (pw.stdout || '').trim().slice(0, 1000), (pw.stderr || '').trim().slice(0, 1000))
  }
  log('done')
  try {
    const self = readFileSync('/etc/hostname', 'utf8').trim()
    const del = await api(`/containers/${self}?force=1`, { method: 'DELETE' })
    log('self-remove', del.status)
  } catch (e) { log('self-remove error', e.message) }
}

main().catch(async (e) => {
  log('FATAL', e && e.stack || e)
  try { await api('/containers/dsh/start', { method: 'POST' }) } catch {}
  process.exit(1)
})
