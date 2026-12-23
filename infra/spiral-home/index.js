/**
 * Host half of Spiral UI: one read-only snapshot route for the home panel.
 * It reads a fixed set of project files and never accepts a path from the request.
 */
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildSnapshot } from '../spiral-finance/core.mjs'
import { readSecretValue, fetchDeepSeekBalance, fetchOpenRouterCredits } from '../spiral-finance/providers.mjs'
import { buildExtras, buildExport } from '../spiral-finance/extras.mjs'
import { memorySnapshot } from './memory.mjs'
import { schemeSnapshot, economySnapshot } from './scheme.mjs'
import { readSelfdev, selfdevSnapshot, addCandidate, setGate, STAGES } from './selfdev.mjs'
import { historySnapshot, updatesSnapshot, prepareUpdates, requestUpdate } from './updates.mjs'
import { dispatcherData, readEditorialQueue } from './dispatcher.mjs'
import { readAudit } from './audit.mjs'
import { gateState, gateRun, dietState, guardsFacts, noAiState, noAiCheck } from './checks.mjs'
import { buildWindow, formatWindow } from './noai.mjs'
import { listMcpServers, toggleMcpServer, gatewayAdminBase } from './mcp-servers.mjs'
import { loadReglament } from './reglament.mjs'
import { loadModelsHealth } from './e620.mjs'
import { localePayload } from './i18n.mjs'
import { registerStratumApiV1 } from './api-v1.mjs'
import { pendingApprovals } from './api-approval.mjs'
import { approvalHandlers, approvalDecideHandler } from './api-write.mjs'
import { notifyTelegramApproval } from './api-approval-notify.mjs'

// бывшие обёртки остаются в live-профиле до переноса, проверки и отдельного «да»; пути маршрутов не пересекаются

export const name = 'stratum-spiral-home'
export const inject = ['connection', 'webServer']

const ROUTES = '/api/stratum-spiral-home'
const VERSION = '0.22.0'
const FINANCE_CACHE_MS = 60_000
const MEMORY_CACHE_MS = 30_000
const DISPATCHER_CACHE_MS = 60_000
let dispatcherCache = { at: 0, root: '', value: null }
let dispatcherInflight = null
let financeCache = { at: 0, value: null }
let memoryCache = { at: 0, root: '', value: null }
let schemeCache = { at: 0, root: '', value: null }
const SCHEME_CACHE_MS = 60_000
let economyCache = { at: 0, value: null }
const ECONOMY_CACHE_MS = 5 * 60_000
const DEFAULT_SECRET_FILES = {
  deepseek: '/run/secrets/deepseek.env',
  openrouter: '/run/secrets/openrouter.env',
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function messageText(message) {
  return (Array.isArray(message?.content) ? message.content : []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n')
}

function notice(text, summary) {
  const content = Object.freeze([Object.freeze({ type: 'text', text })])
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content,
    source: Object.freeze({ kind: 'no-ai-window', form: 'notice', summary: String(summary).slice(0, 120) }),
  })
}

function stepSummaryEnabled(root) {
  try {
    const raw = JSON.parse(readFileSync(join(root, 'var', 'token-tweaks.json'), 'utf8'))
    return !raw || raw.stepNoAiSummary !== false
  } catch {
    return true
  }
}

function baselineNumber(root, pick) {
  try {
    return Number(pick(readJson(join(root, 'docs', 'tasks', 'savings-baseline.json')) || {})) || undefined
  } catch {
    return undefined
  }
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

function presetRows(root) {
  const catalog = readJson(join(root, 'infra', 'spiral-home', 'presets', 'catalog.json'))
  const rows = catalog && Array.isArray(catalog.presets) ? catalog.presets : []
  return rows
    .filter((row) => row && typeof row.id === 'string')
    .map((row) => ({
      id: row.id,
      name: String(row.name || row.id),
      description: String(row.description || ''),
      tokens: Number(row.tokens) || 0,
      tools: Number(row.tools) || 0,
      mcp: Boolean(row.mcp),
      order: Number(row.order) || 0,
    }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

/** Каталог скриптов и выключателей — только чтение. */
function scriptsSnapshot(root) {
  const registry = readJson(join(root, 'docs', 'scripts', 'registry.json'))
  if (!registry || !Array.isArray(registry.scripts)) return { total: 0, groups: [], switches: [], state: {} }
  const groups = new Map()
  for (const s of registry.scripts) {
    const g = String(s.group || 'скрипт')
    const cur = groups.get(g) || []
    cur.push({ path: String(s.path || ''), kind: String(s.kind || ''), desc: String(s.desc || '') })
    groups.set(g, cur)
  }
  const stateRaw = readJson(join(root, 'var', 'script-switches.json'))
  const state = stateRaw && stateRaw.switches && typeof stateRaw.switches === 'object' ? stateRaw.switches : {}
  return {
    total: registry.scripts.length,
    groups: [...groups.entries()].map(([name, items]) => ({ name, items })),
    switches: Array.isArray(registry.switches) ? registry.switches.map((s) => ({ id: String(s.id || ''), kind: String(s.kind || ''), title: String(s.title || ''), entry: String(s.entry || '') })) : [],
    state,
  }
}

function noAiSnapshot(root) {
  const rules = readJson(join(root, 'docs', 'rules', 'registry.json'))
  const tools = readJson(join(root, 'docs', 'tools', 'registry.json'))
  const rule = (Array.isArray(rules?.rules) ? rules.rules : []).find((x) => x && x.id === 'R-27') || null
  const tool = (Array.isArray(tools) ? tools : []).find((x) => x && x.id === 'session-ai-review') || null
  let latest = null
  try {
    const dir = join(root, 'docs', 'history')
    const files = readdirSync(dir)
      .filter((f) => /-session-ai-review(?:-[a-z0-9]+)?\.md$/i.test(f))
      .map((name) => {
        const base = /^\d{4}-\d{2}-\d{2}-session-ai-review\.md$/i.test(name)
        return { name, mtime: statSync(join(dir, name)).mtimeMs, base }
      })
      .sort((a, b) => b.mtime - a.mtime || Number(a.base) - Number(b.base) || b.name.localeCompare(a.name))
    if (files.length) {
      const file = files[0].name
      const text = readFileSync(join(dir, file), 'utf8')
      latest = { file: 'docs/history/' + file, excerpt: text.slice(0, 1800) }
    }
  } catch { /* истории может не быть */ }
  return { rule, tool, latest }
}

/** Fixed, read-only snapshot of the project state for the home panel. */
export function snapshot(root, now = Date.now(), { memory } = {}) {
  return {
    ok: true,
    version: VERSION,
    generatedAt: new Date(now).toISOString(),
    plan: compactPlan(root),
    claims: liveClaims(root, now),
    notes: liveNotes(root, now),
    events: recentEvents(root),
    plugins: pluginRows(root),
    presets: presetRows(root),
    scripts: scriptsSnapshot(root),
    selfdev: { ...readSelfdev(root), stages: STAGES },
    history: historySnapshot(root, now),
    memory: memory || memorySnapshot(root, now),
    noAi: noAiSnapshot(root),
    rules: rulesSnapshot(root),
    skills: skillsSnapshot(root),
    tasks: tasksSnapshot(root),
    approvals: pendingApprovals(root, now),
  }
}

/** Read-only: реестр правил из docs/rules/registry.json. */
export function rulesSnapshot(root) {
  const reg = readJson(join(root, 'docs', 'rules', 'registry.json'))
  const rows = reg && Array.isArray(reg.rules) ? reg.rules : []
  return rows
    .filter((r) => r && typeof r.id === 'string')
    .map((r) => ({
      id: String(r.id),
      rule: String(r.rule || ''),
      doc: String(r.doc || ''),
      check: String(r.check || ''),
      kind: String(r.kind || ''),
    }))
    .sort((a, b) => a.id.localeCompare(b.id, 'ru'))
}

/** Read-only: скилы проекта (.agents/skills/<name>/SKILL.md). */
export function skillsSnapshot(root) {
  const dir = join(root, '.agents', 'skills')
  if (!existsSync(dir)) return []
  const rows = []
  let names = []
  try { names = readdirSync(dir).sort() } catch { names = [] }
  for (const dirName of names) {
    const file = join(dir, dirName, 'SKILL.md')
    if (!existsSync(file)) continue
    let text = ''
    try { text = readFileSync(file, 'utf8') } catch { continue }
    const meta = {}
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    if (fm) {
      for (const line of fm[1].split(/\r?\n/)) {
        const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (m) meta[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '')
      }
    }
    rows.push({
      name: meta.name || dirName,
      dir: dirName,
      description: meta.description || '',
      whenToUse: meta.whenToUse || '',
      path: '.agents/skills/' + dirName + '/SKILL.md',
    })
  }
  return rows
}

/** Read-only: зарегистрированные задачи/таймеры из docs/tasks/registry.json. */
export function tasksSnapshot(root) {
  const reg = readJson(join(root, 'docs', 'tasks', 'registry.json'))
  const rows = reg && Array.isArray(reg.tasks) ? reg.tasks : []
  return rows
    .filter((t) => t && typeof t.id === 'string')
    .map((t) => ({
      id: String(t.id),
      title: String(t.title || t.id),
      kind: String(t.kind || ''),
      unit: String(t.unit || ''),
      schedule: String(t.schedule || ''),
      note: String(t.note || ''),
    }))
    .sort((a, b) => a.id.localeCompare(b.id, 'ru'))
}

function cachedMemory(root, now) {
  if (memoryCache.value && memoryCache.root === root && now - memoryCache.at < MEMORY_CACHE_MS) return memoryCache.value
  const value = memorySnapshot(root, now)
  memoryCache = { at: now, root, value }
  return value
}

function raceTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms) })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export function writeFinanceSnapshot({ root, now = Date.now(), sessionsDir, snapshotFile } = {}) {
  const sessionsRoot = sessionsDir || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  const file = snapshotFile || join(root, 'var', 'finance', 'snapshot.json')
  const snapshot = buildSnapshot({
    sessionsDir: sessionsRoot,
    tasksFile: join(root, 'docs', 'tasks', 'registry.json'),
    pricesFile: join(root, 'docs', 'finance-prices.json'),
    topupsFile: join(root, 'var', 'finance', 'topups.json'),
    now,
    days: 30,
  })
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + now
  writeFileSync(tmp, JSON.stringify(snapshot, null, 2) + '\n')
  renameSync(tmp, file)
  return { file, snapshot }
}

export async function financeData({ root, now = Date.now(), fetchImpl = fetch, sessionsDir, secretFiles = DEFAULT_SECRET_FILES, snapshotFile } = {}) {
  const sessionsRoot = sessionsDir || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  const pricesFile = join(root, 'docs', 'finance-prices.json')
  const pricesMeta = readJson(pricesFile) || {}
  const budgetMeta = readJson(join(root, 'var', 'finance', 'budget.json')) || null
  const pricesStatus = readJson(join(root, 'var', 'finance', 'prices-update-status.json')) || null
  const prebuiltFile = snapshotFile === null ? null : (snapshotFile || join(root, 'var', 'finance', 'snapshot.json'))
  let snapshotData = null
  let snapshotSource = 'computed'
  let snapshotAgeMs = null
  let snapshotStale = false
  if (prebuiltFile && existsSync(prebuiltFile)) {
    try {
      const prebuilt = readJson(prebuiltFile)
      if (prebuilt && prebuilt.schema === 'finance-snapshot/1') {
        snapshotData = prebuilt
        snapshotSource = 'file'
        snapshotAgeMs = Math.max(0, now - statSync(prebuiltFile).mtimeMs)
        snapshotStale = snapshotAgeMs > 15 * 60_000
      }
    } catch {}
  }
  if (!snapshotData) {
    snapshotData = buildSnapshot({
      sessionsDir: sessionsRoot,
      tasksFile: join(root, 'docs', 'tasks', 'registry.json'),
      pricesFile,
      topupsFile: join(root, 'var', 'finance', 'topups.json'),
      now,
      days: 30,
    })
  }
  const balances = []
  const errors = []
  const dsKey = readSecretValue(secretFiles?.deepseek, 'DEEPSEEK_API_KEY')
  const orKey = readSecretValue(secretFiles?.openrouter, 'OPENROUTER_API_KEY')
  const loadBalance = (label, fn) => raceTimeout(fn(), 5000).then((row) => ({ row })).catch(() => ({ error: label + ': баланс недоступен' }))
  const [dsResult, orResult] = await Promise.all([
    dsKey ? loadBalance('deepseek', () => fetchDeepSeekBalance({ key: dsKey, fetchImpl })) : Promise.resolve(null),
    orKey ? loadBalance('openrouter', () => fetchOpenRouterCredits({ key: orKey, fetchImpl })) : Promise.resolve(null),
  ])
  for (const result of [dsResult, orResult]) {
    if (result?.row) balances.push(result.row)
    if (result?.error) errors.push(result.error)
  }
  return {
    ok: true,
    snapshotSource,
    snapshotAgeMs,
    snapshotStale,
    version: VERSION,
    generatedAt: new Date(now).toISOString(),
    snapshot: snapshotData,
    pricing: {
      source: String(pricesMeta.source || ''),
      checkedAt: String(pricesMeta.checkedAt || ''),
      lastSuccessAt: String(pricesMeta.lastSuccessAt || ''),
      previousCheckedAt: String(pricesMeta.previousCheckedAt || ''),
      sources: pricesMeta.sources || null,
      note: String(pricesMeta.note || ''),
      currency: String(pricesMeta.currency || 'USD'),
      status: pricesStatus || null,
    },
    extras: buildExtras(snapshotData, { budget: budgetMeta, now }),
    export: { csv: `${ROUTES}/finance/export?format=csv&days=30`, json: `${ROUTES}/finance/export?format=json&days=30`, timezone: 'Europe/Moscow' },
    balances,
    errors,
  }
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const auto = config.auto !== false
  const injectedFor = new WeakMap()
  if (auto && typeof ctx.on === 'function') {
    ctx.on('agent/pre-step', async ({ agent, messages, signal }, next) => {
      const decision = await next()
      if (decision?.kind === 'reject' || signal?.aborted) return decision
      const meta = agent?.session?.header?.meta || agent?.options?.meta
      if (meta?.origin === 'subagent' || Number(meta?.delegationDepth) > 0) return decision
      const decisionMessages = Array.isArray(decision.messages) ? decision.messages : []
      const lastUserIndex = decisionMessages.findLastIndex((m) => m?.source?.kind === 'user' && messageText(m).trim())
      if (lastUserIndex >= 0 && decisionMessages.slice(lastUserIndex + 1).some((m) => m?.source?.kind === 'no-ai-window')) return decision
      const user = [...(Array.isArray(messages) ? messages : [])].reverse().find((m) => m?.source?.kind === 'user' && messageText(m).trim())
      if (!user) return decision
      if (agent && injectedFor.get(agent) === user) return decision
      const text = messageText(user).trim().slice(0, 8000)
      if (!text) return decision
      const window = buildWindow(text, {
        avgPrompt: baselineNumber(root, (b) => b.totals?.avgPrompt),
        newSessionPrompt: baselineNumber(root, (b) => b.newSessionPrompt),
      })
      try {
        mkdirSync(join(root, 'var', 'no-ai'), { recursive: true })
        writeFileSync(join(root, 'var', 'no-ai', 'last.json'), JSON.stringify({ request: text, window, at: new Date().toISOString() }, null, 2) + '\n')
      } catch { /* состояние — необязательное */ }
      const stepHint = stepSummaryEnabled(root)
        ? '\n\nБез ИИ (шаг): в плане — пункт про анализ без ИИ, в конце ответа — строка «Без ИИ: …» (что и как сделано без ИИ / что можно было скриптом).'
        : ''
      const injected = notice(`Красное окно (авто, без ИИ):\n${formatWindow(window)}${stepHint}`, 'Красное окно без ИИ')
      if (agent) injectedFor.set(agent, user)
      return { ...decision, messages: [...decisionMessages, injected] }
    }, { prepend: true })
  }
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
        const now = Date.now()
        return json(snapshot(root, now, { memory: cachedMemory(root, now) }))
      } catch {
        return json({ ok: false, error: 'state', message: 'не удалось собрать снимок Spiral' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(route), '@stratum/spiral-home: состояние')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/state`)
  const financeRoute = {
    path: `${ROUTES}/finance`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const now = Date.now()
        if (financeCache.value && now - financeCache.at < FINANCE_CACHE_MS) return json(financeCache.value)
        const value = await financeData({ root, now })
        financeCache = { at: now, value }
        return json(value)
      } catch {
        return json({ ok: false, error: 'finance', message: 'не удалось собрать финансовый снимок' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(financeRoute), '@stratum/spiral-home: финансы')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/finance`)
  const schemeRoute = {
    path: `${ROUTES}/scheme`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const now = Date.now()
        if (schemeCache.value && schemeCache.root === root && now - schemeCache.at < SCHEME_CACHE_MS) return json(schemeCache.value)
        const value = schemeSnapshot(root, now, { plugins: pluginRows(root), version: VERSION })
        schemeCache = { at: now, root, value }
        return json(value)
      } catch {
        return json({ ok: false, error: 'scheme', message: 'не удалось собрать блок-схему' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(schemeRoute), '@stratum/spiral-home: блок-схема')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/scheme`)
  const selfdevRoute = {
    path: `${ROUTES}/selfdev`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        return json({ ok: true, version: VERSION, ...selfdevSnapshot(root) })
      } catch {
        return json({ ok: false, error: 'selfdev', message: 'не удалось прочитать саморазвитие' }, 500)
      }
    },
  }
  const selfdevSetRoute = {
    path: `${ROUTES}/selfdev/set`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'нужен JSON' }, 400) }
      try {
        if (body && body.action === 'add') addCandidate(root, body)
        else if (body && body.action === 'gate') setGate(root, body)
        else return json({ ok: false, error: 'bad-action', message: 'неизвестное действие' }, 400)
        return json({ ok: true, version: VERSION, ...selfdevSnapshot(root) })
      } catch (e) {
        const message = String(e && e.message || e)
        const status = ['not-found', 'bad-title', 'bad-url', 'duplicate'].includes(message) ? 400 : message === 'previous-stage-not-checked' ? 409 : 500
        return json({ ok: false, error: message, message }, status)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(selfdevRoute), '@stratum/spiral-home: саморазвитие')
  ctx.effect?.(() => ctx.connection.fetch.register(selfdevSetRoute), '@stratum/spiral-home: изменение саморазвития')
  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/selfdev и /selfdev/set`)
  const economyRoute = {
    path: `${ROUTES}/economy`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const now = Date.now()
        if (economyCache.value && now - economyCache.at < ECONOMY_CACHE_MS) return json(economyCache.value)
        const value = { ok: true, version: VERSION, ...economySnapshot(root, now) }
        economyCache = { at: now, value }
        return json(value)
      } catch {
        return json({ ok: false, error: 'economy', message: 'не удалось посчитать экономию токенов' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(economyRoute), '@stratum/spiral-home: экономия токенов')
  const updatesRoute = {
    path: `${ROUTES}/updates`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json({ ok: true, version: VERSION, ...updatesSnapshot(root) }) } catch {
        return json({ ok: false, error: 'updates', message: 'не удалось собрать снимок обновлений' }, 500)
      }
    },
  }
  const updatesSetRoute = {
    path: `${ROUTES}/updates/set`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'нужен JSON' }, 400) }
      try {
        if (body && body.action === 'prepare') return json({ ok: true, version: VERSION, ...prepareUpdates(root) })
        if (body && body.action === 'update') return json({ ok: true, version: VERSION, ...requestUpdate(root) })
        return json({ ok: false, error: 'bad-action', message: 'неизвестное действие' }, 400)
      } catch (e) {
        const message = String(e && e.message || e)
        return json({ ok: false, error: message, message: message === 'prepare-first' ? 'Сначала подготовьте систему к обновлению и дождитесь зелёных проверок' : message }, e && e.status ? e.status : 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(updatesRoute), '@stratum/spiral-home: обновления')
  ctx.effect?.(() => ctx.connection.fetch.register(updatesSetRoute), '@stratum/spiral-home: подготовка обновления')
  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/updates и /updates/set, /economy`)
  const dispatcherRoute = {
    path: `${ROUTES}/dispatcher`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      try {
        let refresh = false
        try {
          const url = new URL(request && request.url ? request.url : '/', 'http://localhost')
          refresh = url.searchParams.get('refresh') === '1'
        } catch { /* без url — обычный кэш */ }
        const now = Date.now()
        if (!refresh && dispatcherCache.root === root && dispatcherCache.value && now - dispatcherCache.at < DISPATCHER_CACHE_MS) {
          return json(dispatcherCache.value)
        }
        const key = `${root}|${refresh ? 'force' : 'cached'}`
        if (!dispatcherInflight || dispatcherInflight.key !== key) {
          const promise = dispatcherData({ root, now }).finally(() => {
            if (dispatcherInflight && dispatcherInflight.key === key) dispatcherInflight = null
          })
          dispatcherInflight = { key, promise }
        }
        const value = await dispatcherInflight.promise
        if (value && value.ok) dispatcherCache = { at: Date.now(), root, value }
        return json(value)
      } catch {
        return json({ ok: false, error: 'dispatcher', message: 'не удалось собрать данные диспетчерской' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(dispatcherRoute), '@stratum/spiral-home: диспетчерская')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/dispatcher`)
  const editorialRoute = {
    path: `${ROUTES}/editorial`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json({ ok: true, ...readEditorialQueue(root) }) } catch { return json({ ok: false, error: 'editorial', message: 'не удалось прочитать очередь статей' }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(editorialRoute), '@stratum/spiral-home: редакция')
  const auditRoute = {
    path: `${ROUTES}/audit`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json(readAudit(root)) } catch { return json({ ok: false, schema: 'context-audit/1', empty: 'не удалось прочитать снимок аудита' }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(auditRoute), '@stratum/spiral-home: аудит контекста')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/audit`)
  const genuiAuditRoute = {
    path: `${ROUTES}/genui/audit`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'нужен JSON' }, 400) }
      const modes = new Set(['off', 'mini', 'standard', 'plus'])
      if (!body || !modes.has(body.from) || !modes.has(body.to)) return json({ ok: false, error: 'bad-mode', message: 'неизвестный тир GenUI' }, 400)
      try {
        mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
        appendFileSync(join(root, 'var', 'spiral', 'genui-tier.jsonl'), JSON.stringify({ ts: new Date().toISOString(), from: body.from, to: body.to }) + '\n')
        return json({ ok: true })
      } catch { return json({ ok: false, error: 'audit', message: 'не удалось записать аудит GenUI' }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(genuiAuditRoute), '@stratum/spiral-home: аудит GenUI')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/genui/audit`)
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/editorial`)
  const gateStateRoute = {
    path: `${ROUTES}/gate/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      const r = gateState(root)
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(gateStateRoute), '@stratum/spiral-home: состояние гейта')
  const gateRunRoute = {
    path: `${ROUTES}/gate/run`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body = {}
      try { body = await request.json() } catch { /* пустое тело допустимо */ }
      const only = Array.isArray(body?.only) ? body.only.map(String).slice(0, 20) : undefined
      const skip = Array.isArray(body?.skip) ? body.skip.map(String).slice(0, 20) : undefined
      const r = await gateRun({ root, only, skip, timeoutMs: config.timeoutMs })
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(gateRunRoute), '@stratum/spiral-home: запуск гейта')
  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/gate/state и /gate/run`)
  const dietRoute = {
    path: `${ROUTES}/diet/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      const r = dietState(root)
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(dietRoute), '@stratum/spiral-home: диета AGENTS')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/diet/state`)
  const guardsRoute = {
    path: `${ROUTES}/guards/facts`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      let url
      try { url = new URL(request.url, 'http://localhost') } catch { return json({ ok: false, error: 'bad-url' }, 400) }
      const card = url.searchParams.get('card') || ''
      const session = url.searchParams.get('session') || ''
      const r = guardsFacts({ root, card, session })
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(guardsRoute), '@stratum/spiral-home: факты стражей')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/guards/facts`)
  const noAiStateRoute = {
    path: `${ROUTES}/noai/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      const r = noAiState(root)
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(noAiStateRoute), '@stratum/spiral-home: состояние красного окна')
  const noAiCheckRoute = {
    path: `${ROUTES}/noai/check`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400) }
      const r = noAiCheck({ root, text: body?.request })
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(noAiCheckRoute), '@stratum/spiral-home: проверка красного окна')
  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/noai/state и /noai/check`)
  const mcpServersRoute = {
    path: `${ROUTES}/mcp-servers`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      const r = await listMcpServers({ base: gatewayAdminBase(config) })
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(mcpServersRoute), '@stratum/spiral-home: MCP-серверы шлюза')
  const mcpToggleRoute = {
    path: `${ROUTES}/mcp/toggle`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400) }
      const r = await toggleMcpServer({ base: gatewayAdminBase(config), server: body?.server, enabled: body?.enabled })
      return json(r.body, r.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(mcpToggleRoute), '@stratum/spiral-home: тумблер MCP-сервера')
  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/mcp-servers и /mcp/toggle`)
  const reglamentRoute = {
    path: `${ROUTES}/reglament`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json({ ok: true, version: VERSION, ...loadReglament(root) }) } catch (e) { return json({ ok: false, error: 'reglament', message: String((e && e.message) || e) }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(reglamentRoute), '@stratum/spiral-home: регламент и экономия')
  const reglamentProposeRoute = {
    path: `${ROUTES}/reglament/propose`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400) }
      const taskId = String(body?.taskId || '').slice(0, 80)
      if (!taskId || !/^[A-Za-z0-9_-]+$/.test(taskId)) return json({ ok: false, error: 'bad-task', message: 'нужен taskId' }, 400)
      if (body?.confirm !== true) return json({ ok: false, error: 'confirm-required', message: 'нужно подтверждение: создастся ветка и draft-PR с юнитом; дубли таймеров запрещены' }, 400)
      const state = loadReglament(root)
      const proposal = (state.proposals || []).find((p) => p.taskId === taskId)
      if (!proposal) return json({ ok: false, error: 'no-proposal', message: 'задача не найдена или не является dsh-задачей' }, 404)
      if (!proposal.canCreate) return json({ ok: false, error: 'blocked', message: proposal.blockedReason || 'PR недоступен', proposal }, 409)
      try {
        const out = execFileSync(process.execPath, [join(root, 'scripts', 'reglament-propose.mjs'), '--task', taskId, '--create-pr', '--confirm'], { cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024 })
        let res = null
        try { res = JSON.parse(out) } catch {}
        if (!res) return json({ ok: false, error: 'bad-output', message: String(out).slice(0, 400) }, 502)
        return json(res, res.ok ? 200 : 502)
      } catch (e) {
        let res = null
        try { res = JSON.parse(String(e.stdout || '')) } catch {}
        return json(res || { ok: false, error: 'propose-failed', message: String((e && e.stderr) || (e && e.message) || e).slice(0, 600) }, 502)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(reglamentProposeRoute), '@stratum/spiral-home: draft-PR юнита')
  const approvalsDecideRoute = {
    path: `${ROUTES}/approvals/decide`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      return approvalDecideHandler({ root })(request)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(approvalsDecideRoute), '@stratum/spiral-home: решение API approval из веба')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/approvals/decide`)
  const modelsHealthRoute = {
    path: `${ROUTES}/models-health`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json({ ok: true, version: VERSION, ...loadModelsHealth(root) }) } catch (e) { return json({ ok: false, error: 'models-health', message: String((e && e.message) || e) }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(modelsHealthRoute), '@stratum/spiral-home: модели/кэш/скиллы')
  const financeExportRoute = {
    path: `${ROUTES}/finance/export`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      try {
        const url = new URL(request && request.url ? request.url : '/', 'http://localhost')
        const format = String(url.searchParams.get('format') || 'csv').toLowerCase() === 'json' ? 'json' : 'csv'
        const days = Math.max(1, Math.min(365, Number(url.searchParams.get('days')) || 30))
        const from = String(url.searchParams.get('from') || '').slice(0, 10)
        const to = String(url.searchParams.get('to') || '').slice(0, 10)
        const now = Date.now()
        let value = financeCache.value && now - financeCache.at < FINANCE_CACHE_MS ? financeCache.value : null
        if (!value) { value = await financeData({ root, now }); financeCache = { at: now, value } }
        const out = buildExport(value.snapshot, { format, days, from, to })
        return new Response(out.body, { status: 200, headers: { 'content-type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
      } catch {
        return json({ ok: false, error: 'finance-export', message: 'не удалось экспортировать финансы' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(financeExportRoute), '@stratum/spiral-home: экспорт финансов')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/finance/export`)
  const financeRefreshRoute = {
    path: `${ROUTES}/finance/refresh`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const { snapshot } = writeFinanceSnapshot({ root, now: Date.now() })
        financeCache = { at: 0, value: null }
        return json({ ok: true, generatedAt: snapshot.generatedAt || null })
      } catch {
        return json({ ok: false, error: 'finance-refresh', message: 'не удалось пересобрать снимок' }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(financeRefreshRoute), '@stratum/spiral-home: пересборка снимка финансов')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/finance/refresh`)
  const i18nRoute = {
    path: `${ROUTES}/i18n`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      try {
        const url = new URL(request && request.url ? request.url : '/', 'http://localhost')
        return json({ version: VERSION, ...localePayload(root, url.searchParams.get('lang') || 'ru') })
      } catch (e) { return json({ ok: false, error: 'i18n', message: String((e && e.message) || e) }, 500) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(i18nRoute), '@stratum/spiral-home: языковой пакет')
  ctx.logger?.info?.(`@stratum/spiral-home: маршрут ${ROUTES}/i18n`)
  registerStratumApiV1(ctx, {
    root,
    version: VERSION,
    handlers: {
      state: route.fetch,
      i18n: i18nRoute.fetch,
      dispatcherQueue: dispatcherRoute.fetch,
      guards: guardsRoute.fetch,
      noai: noAiStateRoute.fetch,
      reglament: reglamentRoute.fetch,
      modelsHealth: modelsHealthRoute.fetch,
      ...approvalHandlers({ root, proposeRoute: reglamentProposeRoute, notifyApproval: notifyTelegramApproval }),
    },
  })

  ctx.logger?.info?.(`@stratum/spiral-home: маршруты ${ROUTES}/reglament, /reglament/propose и /models-health`)
}
