/**
 * Host half of Spiral Home: one read-only snapshot route for the home panel.
 * It reads a fixed set of project files and never accepts a path from the request.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const name = 'stratum-spiral-home'
export const inject = ['connection']

const ROUTES = '/api/stratum-spiral-home'
const VERSION = '0.3.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function readDir(path) {
  try {
    return readdirSync(path).filter((name) => name.endsWith('.json'))
  } catch {
    return []
  }
}

function liveClaims(root, now) {
  const dir = join(root, '.cache', 'session-claims')
  const rows = []
  for (const name of readDir(dir)) {
    const row = readJson(join(dir, name))
    if (!row || !Array.isArray(row.paths)) continue
    const ts = Number(row.ts)
    const ttl = Number(row.ttl || 90)
    if (!Number.isFinite(ts) || !Number.isFinite(ttl)) continue
    const age = now - ts
    if (age > ttl * 60_000) continue
    rows.push({
      id: name.slice(0, -5),
      session: String(row.session || ''),
      topic: String(row.topic || ''),
      branch: String(row.branch || ''),
      paths: row.paths.slice(0, 30),
      age_min: Math.max(0, Math.round(age / 60_000)),
      ttl,
    })
  }
  return rows.sort((a, b) => a.age_min - b.age_min)
}

function liveNotes(root, now) {
  const dir = join(root, '.cache', 'session-notes')
  const rows = []
  for (const name of readDir(dir)) {
    const row = readJson(join(dir, name))
    if (!row || !row.id || !row.to || !row.text) continue
    if (row.expires) {
      const expires = Date.parse(row.expires)
      if (!Number.isFinite(expires) || expires <= now) continue
    }
    rows.push({
      id: String(row.id),
      from: String(row.from || ''),
      to: String(row.to),
      topic: String(row.topic || ''),
      text: String(row.text).slice(0, 500),
      read: Boolean(row.read),
      ts: String(row.ts || ''),
    })
  }
  return rows.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 20)
}

function recentEvents(root) {
  const path = join(root, 'var', 'spiral', 'events.jsonl')
  if (!existsSync(path)) return []
  let lines = []
  try {
    lines = readFileSync(path, 'utf8').trim().split('\n').slice(-40)
  } catch {
    return []
  }
  const rows = []
  for (const line of lines) {
    try {
      const row = JSON.parse(line)
      if (!row || typeof row.type !== 'string') continue
      rows.push({
        ts: String(row.ts || ''),
        type: row.type,
        module: String(row.module || ''),
      })
    } catch {
      // a broken line must not break the whole snapshot
    }
  }
  return rows.reverse().slice(0, 20)
}

function compactPlan(root) {
  const plan = readJson(join(root, 'docs', 'program', 'plan.json'))
  if (!plan || typeof plan !== 'object') return null
  const pick = (rows) => (Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object').map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
  })) : [])
  return {
    current: plan.current || '',
    next: plan.next || '',
    pulse: plan.pulse || {},
    updated: plan.updated || '',
    stages: pick(plan.stages),
    contours: pick(plan.contours),
    principles: Array.isArray(plan.principles)
      ? plan.principles.filter((row) => row && typeof row === 'object').map((row) => ({ id: row.id, title: row.title }))
      : [],
  }
}

function pluginGroup(path) {
  if (path.startsWith('infra/spiral-')) return 'Spiral'
  if (path.startsWith('infra/dsh-')) return 'DSH'
  return 'Контур'
}

function pluginRows(root) {
  const registry = readJson(join(root, 'docs', 'portal', 'code-review.json'))
  if (!registry || !Array.isArray(registry.modules)) return []
  const rows = []
  for (const module of registry.modules) {
    if (!module || typeof module.id !== 'string' || typeof module.path !== 'string') continue
    const pkg = readJson(join(root, module.path, 'package.json'))
    const name = (pkg && typeof pkg.name === 'string' && pkg.name) || (typeof module.title === 'string' ? module.title : module.id)
    const version = (pkg && typeof pkg.version === 'string' && pkg.version) || (typeof module.version === 'string' ? module.version : '')
    rows.push({
      id: module.id,
      name,
      version,
      description: pkg && typeof pkg.description === 'string' ? pkg.description : '',
      group: pluginGroup(module.path),
      path: module.path,
      tests: String(module.tests || 'pending'),
      review: String(module.review || 'pending'),
      polygon: String(module.polygon || 'pending'),
      link: '/code-review.html',
    })
  }
  return rows.sort((a, b) => a.group.localeCompare(b.group, 'ru') || a.name.localeCompare(b.name, 'ru'))
}

/** Fixed, read-only snapshot of the project state for the home panel. */
export function snapshot(root, now = Date.now()) {
  return {
    ok: true,
    version: VERSION,
    generatedAt: new Date(now).toISOString(),
    plan: compactPlan(root),
    claims: liveClaims(root, now),
    notes: liveNotes(root, now),
    events: recentEvents(root),
    plugins: pluginRows(root),
  }
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/spiral-home: нет ctx.connection.fetch — маршрут состояния не зарегистрирован')
    return
  }
  const route = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        return json(snapshot(root))
      } catch {
        return json({ ok: false, error: 'state', message: 'не удалось собрать снимок Spiral' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(route), '@stratum/spiral-home: состояние')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/state`)
}
