#!/usr/bin/env node
// Live-проверка Stratum: версии из infra/, API v1 по манифестам, старые маршруты 405.
// Токен/cookie берётся через scripts/dsh-cookie-check.mjs --save (вне git .tmp/dsh-cookie).
// 0 — всё сошлось; 1 — расхождение; сеть/401/404 повторяются до 10 раз.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** Ожидаемые пути OpenAPI из манифестов infra/<plugin>/api/manifest.json. */
export function expectedApiPaths(manifests) {
  const paths = []
  for (const m of manifests) {
    if (!m || typeof m.prefix !== 'string' || !Array.isArray(m.routes)) continue
    for (const route of m.routes) {
      const parts = String(route).trim().split(/\s+/)
      if (parts.length !== 2) continue
      paths.push(m.prefix.replace(/\/+$/, '') + '/' + parts[1].replace(/^\/+/, ''))
    }
  }
  return [...new Set(paths)].sort()
}

/** Живые пути read-only proxy-маршрутов (GET) из манифестов. */
export function proxyApiPaths(manifests) {
  const out = []
  for (const m of manifests) {
    if (!m || m.proxy !== true || typeof m.prefix !== 'string' || !Array.isArray(m.routes)) continue
    for (const route of m.routes) {
      const parts = String(route).trim().split(/\s+/)
      if (parts.length !== 2 || parts[0] !== 'GET') continue
      out.push({ name: String(m.name || ''), path: m.prefix.replace(/\/+$/, '') + '/' + parts[1].replace(/^\/+/, '') })
    }
  }
  return out
}

/** Версия установленного live-плагина из DSH_HOME/plugins-live (DSH_HOME или /root/.dsh). */
export function installedPluginVersion(dshHome, dir) {
  const file = path.join(dshHome, 'plugins-live', dir, 'package.json')
  if (!fs.existsSync(file)) throw new Error('live plugin package not found: ' + file)
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (pkg.name !== '@stratum/' + (dir === 'spiral-home' ? 'spiral-home' : 'spiral-dispatcher')) throw new Error('live plugin package name mismatch: ' + pkg.name)
  return pkg.version
}

// Прочитать манифесты из infra/<name>/api/manifest.json.
export function readManifests(root) {
  const out = []
  for (const name of fs.readdirSync(path.join(root, 'infra'))) {
    const file = path.join(root, 'infra', name, 'api', 'manifest.json')
    if (!fs.existsSync(file)) continue
    out.push(JSON.parse(fs.readFileSync(file, 'utf8')))
  }
  return out
}

export async function verifyLive({ root = process.cwd(), base = (process.env.DSH_WEB_URL || 'https://agents.offlinenet.io'), log = console.log } = {}) {
  const spiral = JSON.parse(fs.readFileSync(path.join(root, 'infra/spiral-home/package.json'), 'utf8'))
  const plugin = JSON.parse(fs.readFileSync(path.join(root, 'infra/dsh-spiral-dispatcher/package.json'), 'utf8'))
  const dshHome = process.env.DSH_HOME || '/root/.dsh'
  const liveSpiral = installedPluginVersion(dshHome, 'spiral-home')
  if (liveSpiral !== spiral.version) throw new Error('live spiral-home version ' + liveSpiral + ' != repo ' + spiral.version)
  const livePlugin = installedPluginVersion(dshHome, 'dsh-spiral-dispatcher')
  if (livePlugin !== plugin.version) throw new Error('live dispatcher version ' + livePlugin + ' != repo ' + plugin.version)
  const manifests = readManifests(root)
  const cleanBase = base.replace(/\/+$/, '')
  const cookieFile = '/workspace/.tmp/dsh-cookie'
  let cookie = ''
  for (let attempt = 0; attempt < 12 && !cookie; attempt += 1) {
    try {
      execFileSync(process.execPath, [path.join(root, 'scripts/dsh-cookie-check.mjs'), '--save'], { stdio: 'ignore', env: { ...process.env, DSH_WEB_URL: cleanBase } })
      if (fs.existsSync(cookieFile)) cookie = fs.readFileSync(cookieFile, 'utf8').trim()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
  if (!cookie) throw new Error('cookie-check: launch-токен не получен')
  const rawGet = async (p, method = 'GET', body) => {
    const res = await fetch(cleanBase + p, {
      method,
      headers: { cookie, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = await res.json().catch(() => null)
    return { status: res.status, json }
  }
  const get = async (p, method = 'GET', body) => {
    let res
    for (let attempt = 0; attempt < 10; attempt += 1) {
      res = await rawGet(p, method, body).catch(() => ({ status: 0, json: null }))
      if (![0, 401, 403, 404, 500, 502, 503, 504].includes(res.status)) return res
      await new Promise((resolve) => setTimeout(resolve, 4000))
    }
    return res
  }
  const st = await get('/api/stratum-spiral-home/state')
  if (st.status !== 200 || st.json?.version !== spiral.version || st.json?.ok !== true) throw new Error('state: ' + st.status + ' ' + JSON.stringify(st.json && { version: st.json.version, ok: st.json.ok }))
  const en = await get('/api/stratum-spiral-home/i18n?lang=en')
  if (en.status !== 200 || en.json?.lang !== 'en' || en.json?.exact !== true || en.json?.strings?.labels?.subtitle !== 'Mathematics Inside' || Object.keys(en.json?.strings?.nav || {}).length !== 22) throw new Error('i18n en bad: ' + JSON.stringify({ status: en.status, lang: en.json?.lang, exact: en.json?.exact, nav: Object.keys(en.json?.strings?.nav || {}).length }))
  const dp = await get('/api/stratum-spiral-home/dispatcher')
  if (dp.status !== 200 || dp.json?.ok !== true || !dp.json?.quotas || !Array.isArray(dp.json?.works)) throw new Error('dispatcher route bad: ' + dp.status)
  if (!dp.json?.ledger || dp.json.ledger.present !== true || typeof dp.json.ledger.open !== 'number' || !Array.isArray(dp.json.ledger.items) || dp.json.ledger.open !== dp.json.ledger.items.length) throw new Error('dispatcher ledger bad: ' + JSON.stringify({ present: dp.json?.ledger?.present, open: dp.json?.ledger?.open, items: dp.json?.ledger?.items?.length }))
  const cat = await get('/spiral-dispatcher/api/session-catalog', 'POST', {})
  if (cat.status !== 200 || cat.json?.ok !== true || !Array.isArray(cat.json?.items) || cat.json.items.length < 1) throw new Error('session-catalog bad: ' + cat.status + ' ' + (cat.json && cat.json.error))
  const fav = await get('/spiral-dispatcher/api/session-history-favorites-list', 'POST', {})
  if (fav.status !== 200 || fav.json?.ok !== true || !Array.isArray(fav.json?.favorites)) throw new Error('favorites-list bad: ' + fav.status)
  const health = await get('/spiral-dispatcher/api/session-health-status', 'POST', {})
  if (health.status !== 200 || health.json?.ok !== true) throw new Error('health-status bad: ' + health.status)
  const old = await rawGet('/manage-session/api/session-catalog', 'POST', {})
  if (old.status === 200) throw new Error('old manager API still answers 200')
  const apiOpen = await get('/api/stratum/v1/openapi.json')
  if (apiOpen.status !== 200 || apiOpen.json?.openapi !== '3.1.0') throw new Error('api v1 openapi bad: ' + apiOpen.status)
  const expected = expectedApiPaths(manifests)
  const missing = expected.filter((p) => !apiOpen.json?.paths?.[p])
  if (missing.length) throw new Error('api v1 openapi missing paths: ' + missing.join(','))
  const apiPlugins = await get('/api/stratum/v1/plugins')
  if (apiPlugins.status !== 200 || apiPlugins.json?.ok !== true || apiPlugins.json?.count < manifests.length) throw new Error('api v1 plugins bad: ' + apiPlugins.status)
  const catPlugins = apiPlugins.json?.plugins || []
  if (!catPlugins.some((p) => p.name === 'spiral-home' && p.version === spiral.version)) throw new Error('api v1 spiral-home plugin version bad')
  if (!catPlugins.some((p) => p.name === 'dispatcher' && p.version === plugin.version)) throw new Error('api v1 dispatcher plugin version bad')
  const apiHealth = await get('/api/stratum/v1/health')
  if (apiHealth.status !== 200 || apiHealth.json?.ok !== true || !Array.isArray(apiHealth.json?.handlers)) throw new Error('api v1 health bad: ' + apiHealth.status)
  const apiState = await get('/api/stratum/v1/spiral-home/state')
  if (apiState.status !== 200 || apiState.json?.ok !== true || apiState.json?.version !== spiral.version) throw new Error('api v1 state facade bad: ' + apiState.status)
  const apiI18n = await get('/api/stratum/v1/spiral-home/i18n?lang=en')
  if (apiI18n.status !== 200 || apiI18n.json?.lang !== 'en') throw new Error('api v1 i18n facade bad: ' + apiI18n.status)
  const apiQueue = await get('/api/stratum/v1/dispatcher/queue')
  if (apiQueue.status !== 200 || apiQueue.json?.ok !== true || !Array.isArray(apiQueue.json?.works)) throw new Error('api v1 dispatcher queue bad: ' + apiQueue.status)
  const proxyManifests = manifests.filter((m) => m && m.proxy === true && typeof m.prefix === 'string')
  for (const { name, path: proxyPath } of proxyApiPaths(manifests)) {
    const res = await rawGet(proxyPath)
    if (res.status !== 200 || res.json?.ok !== true) throw new Error('api v1 proxy ' + name + ' bad: ' + res.status)
  }
  log('verify ok', JSON.stringify({ spiral: spiral.version, plugin: plugin.version, state: st.json.version, nav: Object.keys(en.json.strings.nav).length, enSubtitle: en.json.strings.labels.subtitle, dispatcherWorks: dp.json.works.length, ledgerOpen: dp.json.ledger.open, ledgerItems: dp.json.ledger.items.length, sessions: cat.json.items.length, oldStatus: old.status, apiPlugins: apiPlugins.json.count, apiPaths: Object.keys(apiOpen.json.paths).length, expectedPaths: expected.length, apiHealth: apiHealth.json.ok, apiProxies: proxyManifests.length }))
  return { spiral: spiral.version, plugin: plugin.version, apiPaths: expected }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifyLive().catch((error) => {
    console.error('verify failed: ' + (error && error.message ? error.message : error))
    process.exit(1)
  })
}
