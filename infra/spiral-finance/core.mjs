/**
 * @file infra/spiral-finance/core.mjs
 * @role Read-only finance snapshot for Spiral UI: aggregates DSH session logs,
 *       prices, top-ups and schedule tasks into one versioned contract.
 * @exports SCHEMA, parsePrices, mskDay, readSessionText, readSessions,
 *          classifySession, aggregate, buildSnapshot, summarize
 * @invariants No network, no writes, no secrets; missing price/top-up is null
 *            ("нет данных"), never a made-up zero.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export const SCHEMA = 'finance-snapshot/1'
const MAX_FILES = 5000
const MAX_FILE_BYTES = 32 * 1024 * 1024
const MSK_OFFSET_MS = 3 * 60 * 60 * 1000
const PRICE_FIELDS = ['input', 'cacheRead', 'cacheWrite', 'output']

export function mskDay(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n)) return ''
  return new Date(n + MSK_OFFSET_MS).toISOString().slice(0, 10)
}

export function parsePrices(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const prices = source.prices && typeof source.prices === 'object' ? source.prices : source
  const out = {}
  for (const [key, value] of Object.entries(prices)) {
    if (!value || typeof value !== 'object') continue
    const row = {}
    let ok = true
    for (const field of PRICE_FIELDS) {
      const raw = value[field]
      if (raw === null || raw === undefined || raw === '') { ok = false; break }
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0) { ok = false; break }
      row[field] = n
    }
    if (ok) out[String(key).toLowerCase()] = row
  }
  return out
}

function priceKey(provider, model) {
  return `${String(provider || '').toLowerCase()}/${String(model || '').toLowerCase()}`
}

function findPrice(prices, provider, model) {
  const p = prices || {}
  const pName = String(provider || '').toLowerCase()
  const mName = String(model || '').toLowerCase()
  if (pName && pName !== 'unknown') return p[priceKey(provider, model)] || null
  return p[mName] || null
}

function tokenCost(tokens, price) {
  if (!price) return null
  return (
    (tokens.input * price.input
      + tokens.cacheRead * price.cacheRead
      + tokens.cacheWrite * price.cacheWrite
      + tokens.output * price.output) / 1e6
  )
}

function emptyTokens() {
  return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, total: 0 }
}

function addUsage(target, usage) {
  const input = Number(usage.inputTokens) || 0
  const cacheRead = Number(usage.cacheReadTokens) || 0
  const cacheWrite = Number(usage.cacheWriteTokens) || 0
  const output = Number(usage.outputTokens) || 0
  target.input += input
  target.cacheRead += cacheRead
  target.cacheWrite += cacheWrite
  target.output += output
  target.total += input + cacheRead + cacheWrite + output
  return { input, cacheRead, cacheWrite, output }
}

/**
 * Parse one decompressed DSH session log. Only usage events inside the window
 * are counted; model/provider are taken from the latest request/context.
 */
export function readSessionText(text, { id = '', sinceMs = 0, prices = {}, now = Date.now() } = {}) {
  const session = {
    id,
    title: '',
    preset: '',
    parentSession: '',
    delegationDepth: 0,
    provider: '',
    model: '',
    requests: 0,
    tokens: emptyTokens(),
    costUsd: 0,
    pricedRequests: 0,
    unpricedRequests: 0,
    cacheSavingsUsd: 0,
    firstAt: 0,
    lastAt: 0,
    byDay: new Map(),
    byModel: new Map(),
    byClass: {
      input: { tokens: 0, costUsd: 0, unpriced: 0 },
      cacheRead: { tokens: 0, costUsd: 0, unpriced: 0 },
      cacheWrite: { tokens: 0, costUsd: 0, unpriced: 0 },
      output: { tokens: 0, costUsd: 0, unpriced: 0 },
    },
  }
  let provider = ''
  let model = ''
  for (const line of String(text || '').split('\n')) {
    if (!line) continue
    if (!line.includes('"assistant/message"') && !line.includes('"request/context"') && !line.includes('"request/header"') && !line.includes('"session"') && !line.includes('"session/title"')) continue
    let event
    try { event = JSON.parse(line) } catch { continue }
    const time = Number(event.time) || 0
    if (time) {
      if (!session.firstAt || time < session.firstAt) session.firstAt = time
      if (time > session.lastAt) session.lastAt = time
    }
    if (event.type === 'session/title' && event.data?.title) {
      session.title = String(event.data.title)
    }
    if (event.type === 'session') {
      const data = event.data || event
      if (data.agentPreset) session.preset = String(data.agentPreset)
      if (data.parentSession) session.parentSession = String(data.parentSession)
      if (data.delegationDepth != null) session.delegationDepth = Number(data.delegationDepth) || 0
    }
    if (event.type === 'request/header' && event.data?.header?.config) {
      const cfg = event.data.header.config
      provider = String(cfg.provider || provider || '')
      model = String(cfg.model || model || '')
    }
    if (event.type === 'request/context' && event.data) {
      provider = String(event.data.provider || provider || '')
      model = String(event.data.model || model || '')
    }
    if (event.type !== 'assistant/message' || !event.data?.usage) continue
    const at = time || now
    if (sinceMs && at < sinceMs) continue
    const day = mskDay(at)
    const key = `${provider || 'unknown'}/${model || 'unknown'}`
    const usage = event.data.usage
    const sessionTokens = emptyTokens()
    addUsage(sessionTokens, usage)
    session.requests += 1
    addUsage(session.tokens, usage)
    session.provider = provider || session.provider || 'unknown'
    session.model = model || session.model || 'unknown'

    const dayRow = session.byDay.get(day) || { day, requests: 0, tokens: emptyTokens(), costUsd: 0, unpriced: 0 }
    dayRow.requests += 1
    addUsage(dayRow.tokens, usage)
    const modelRow = session.byModel.get(key) || {
      provider: provider || 'unknown', model: model || 'unknown', requests: 0, tokens: emptyTokens(), costUsd: 0, unpriced: 0,
    }
    modelRow.requests += 1
    addUsage(modelRow.tokens, usage)

    const price = findPrice(prices, provider, model)
    const cost = tokenCost(sessionTokens, price)
    const classUsage = [
      ['input', Number(usage.inputTokens) || 0],
      ['cacheRead', Number(usage.cacheReadTokens) || 0],
      ['cacheWrite', Number(usage.cacheWriteTokens) || 0],
      ['output', Number(usage.outputTokens) || 0],
    ]
    for (const [cls, tok] of classUsage) {
      const row = session.byClass[cls]
      row.tokens += tok
      if (price) row.costUsd += tok * price[cls] / 1e6
      else row.unpriced += tok
    }
    if (cost == null) {
      session.unpricedRequests += 1
      dayRow.unpriced += 1
      modelRow.unpriced += 1
    } else {
      session.pricedRequests += 1
      session.costUsd += cost
      session.cacheSavingsUsd += (Number(usage.cacheReadTokens) || 0) * Math.max(0, price.input - price.cacheRead) / 1e6
      dayRow.costUsd += cost
      modelRow.costUsd += cost
    }
    session.byDay.set(day, dayRow)
    session.byModel.set(key, modelRow)
  }
  return session
}

function walkSessionFiles(root) {
  const files = []
  const visit = (dir, depth) => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isFile() && entry.name === 'session.v4.jsonl.zstd' && files.length < MAX_FILES) files.push(full)
      else if (entry.isDirectory() && depth < 3) visit(full, depth + 1)
    }
  }
  visit(root, 0)
  return files
}

export function readSessions(root, { sinceMs = 0, prices = {}, now = Date.now() } = {}) {
  const sessions = []
  for (const file of walkSessionFiles(root)) {
    let text
    try {
      if (statSync(file).size > MAX_FILE_BYTES) continue
      text = zstdDecompressSync(readFileSync(file)).toString('utf8')
    } catch { continue }
    const id = file.split(/[\\/]/).slice(-2, -1)[0]?.replace(/^session-/, '') || ''
    sessions.push(readSessionText(text, { id, sinceMs, prices, now }))
  }
  return sessions
}

export function readSessionsRanges(root, { prices = {}, now = Date.now(), allSinceMs = 0, periodSinceMs = 0 } = {}) {
  const all = []
  const period = []
  for (const file of walkSessionFiles(root)) {
    let text
    try {
      if (statSync(file).size > MAX_FILE_BYTES) continue
      text = zstdDecompressSync(readFileSync(file)).toString('utf8')
    } catch { continue }
    const id = file.split(/[\\/]/).slice(-2, -1)[0]?.replace(/^session-/, '') || ''
    all.push(readSessionText(text, { id, sinceMs: allSinceMs, prices, now }))
    period.push(readSessionText(text, { id, sinceMs: periodSinceMs, prices, now }))
  }
  return { all, period }
}

export function classifySession(session, tasks = []) {
  const list = Array.isArray(tasks) ? tasks : Array.isArray(tasks?.tasks) ? tasks.tasks : []
  const title = String(session.title || '').trim().toLowerCase()
  const dshTasks = list.filter((t) => t && t.kind === 'dsh')
  let match = null
  for (const task of dshTasks) {
    for (const [source, value] of [['sessionTitle', task.sessionTitle], ['title', task.title]]) {
      const candidate = String(value || '').trim().toLowerCase()
      if (!title || !candidate) continue
      const ok = source === 'sessionTitle'
        ? (title === candidate || title.startsWith(candidate + ' ') || title.startsWith(candidate + ' ·') || title.startsWith(candidate + ':'))
        : title === candidate
      if (ok) {
        match = { task, source }
        break
      }
    }
    if (match) break
  }
  return {
    scheduled: Boolean(match),
    taskId: match?.task?.id || '',
    taskTitle: match?.task?.title || '',
    classifiedBy: match?.source || 'none',
  }
}

function dshTitles(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : Array.isArray(tasks?.tasks) ? tasks.tasks : []
  const out = []
  for (const t of list) {
    if (!t || t.kind !== 'dsh') continue
    if (t.title && !out.includes(t.title)) out.push(t.title)
    if (t.sessionTitle && !out.includes(t.sessionTitle)) out.push(t.sessionTitle)
  }
  return out
}

export function aggregate(sessions, { prices = {}, tasks = [], topups = [], now = Date.now(), days = 30, accountSessions = sessions } = {}) {
  const totals = {
    sessions: 0,
    requests: 0,
    tokens: emptyTokens(),
    costUsd: 0,
    cacheSavingsUsd: 0,
    pricedRequests: 0,
    unpricedRequests: 0,
    byClass: {
      input: { tokens: 0, costUsd: 0, unpriced: 0 },
      cacheRead: { tokens: 0, costUsd: 0, unpriced: 0 },
      cacheWrite: { tokens: 0, costUsd: 0, unpriced: 0 },
      output: { tokens: 0, costUsd: 0, unpriced: 0 },
    },
  }
  const byDay = new Map()
  const byModel = new Map()
  const sessionsOut = []
  const scheduled = { sessions: 0, tokens: 0, costUsd: 0, unpriced: 0 }
  const unclassified = { sessions: 0, tokens: 0, costUsd: 0, unpriced: 0 }
  const subagents = { sessions: 0, tokens: 0, costUsd: 0, unpriced: 0 }

  for (const session of sessions || []) {
    if (!session || !session.requests) continue
    const classification = classifySession(session, tasks)
    const isSubagent = Boolean(session.parentSession) || Number(session.delegationDepth) > 0
    const row = {
      id: session.id,
      title: session.title,
      preset: session.preset,
      provider: session.provider,
      model: session.model,
      parentSession: session.parentSession || '',
      delegationDepth: Number(session.delegationDepth) || 0,
      subagent: isSubagent,
      scheduled: classification.scheduled,
      taskId: classification.taskId,
      taskTitle: classification.taskTitle,
      requests: session.requests,
      tokens: session.tokens,
      costUsd: session.unpricedRequests ? null : session.costUsd,
      cacheSavingsUsd: session.cacheSavingsUsd || 0,
      pricedRequests: session.pricedRequests,
      unpricedRequests: session.unpricedRequests,
      firstAt: session.firstAt,
      lastAt: session.lastAt,
    }
    sessionsOut.push(row)
    totals.sessions += 1
    totals.requests += row.requests
    for (const k of ['input', 'cacheRead', 'cacheWrite', 'output', 'total']) totals.tokens[k] += row.tokens[k]
    for (const cls of ['input', 'cacheRead', 'cacheWrite', 'output']) {
      totals.byClass[cls].tokens += session.byClass[cls].tokens
      totals.byClass[cls].costUsd += session.byClass[cls].costUsd
      totals.byClass[cls].unpriced += session.byClass[cls].unpriced
    }
    totals.costUsd += session.costUsd
    totals.cacheSavingsUsd += session.cacheSavingsUsd || 0
    totals.pricedRequests += session.pricedRequests
    totals.unpricedRequests += session.unpricedRequests

    const bucket = classification.scheduled ? scheduled : unclassified
    bucket.sessions += 1
    bucket.tokens += row.tokens.total
    bucket.costUsd += session.costUsd
    bucket.unpriced += session.unpricedRequests
    if (isSubagent) {
      subagents.sessions += 1
      subagents.tokens += row.tokens.total
      subagents.costUsd += session.costUsd
      subagents.unpriced += session.unpricedRequests
    }
    for (const [day, d] of session.byDay || []) {
      const cur = byDay.get(day) || { day, sessions: 0, requests: 0, tokens: emptyTokens(), costUsd: 0, unpriced: 0 }
      cur.sessions += 1
      cur.requests += d.requests
      for (const k of ['input', 'cacheRead', 'cacheWrite', 'output', 'total']) cur.tokens[k] += d.tokens[k]
      cur.costUsd += d.costUsd
      cur.unpriced += d.unpriced
      byDay.set(day, cur)
    }
    for (const [key, m] of session.byModel || []) {
      const cur = byModel.get(key) || { key, provider: m.provider, model: m.model, sessions: 0, requests: 0, tokens: emptyTokens(), costUsd: 0, unpriced: 0 }
      cur.sessions += 1
      cur.requests += m.requests
      for (const k of ['input', 'cacheRead', 'cacheWrite', 'output', 'total']) cur.tokens[k] += m.tokens[k]
      cur.costUsd += m.costUsd
      cur.unpriced += m.unpriced
      byModel.set(key, cur)
    }
  }

  const accounts = new Map()
  for (const row of topups || []) {
    if (!row || !row.provider) continue
    const at = row.date ? Date.parse(row.date) : NaN
    if (Number.isFinite(at) && at > now) continue
    const accountName = String(row.account || 'default')
    const currency = String(row.currency || 'USD')
    const key = `${row.provider}|${accountName}|${currency}`
    const cur = accounts.get(key) || {
      provider: String(row.provider), account: accountName, currency,
      topups: 0, spentUsd: 0, remainingUsd: null, spentBasis: 'all-time',
    }
    cur.topups += Number(row.amount) || 0
    accounts.set(key, cur)
  }
  const allAccounts = [...accounts.values()]
  const hasUnknownProvider = (accountSessions || []).some((s) => s.requests && (!s.provider || s.provider === 'unknown'))
  for (const account of allAccounts) {
    const rows = (accountSessions || []).filter((s) => s.requests && s.provider && s.provider.startsWith(account.provider))
    const sameGroup = allAccounts.filter((a) => a.provider === account.provider && a.currency === account.currency).length
    const unknown = hasUnknownProvider || rows.some((s) => s.unpricedRequests > 0)
    const currencyOk = account.currency === 'USD'
    account.spentUsd = rows.reduce((n, s) => n + (s.costUsd || 0), 0)
    account.remainingUsd = (unknown || sameGroup > 1 || !currencyOk) ? null : account.topups - account.spentUsd
    if (!currencyOk) account.note = 'currency not USD: no conversion'
    if (sameGroup > 1) account.note = 'multiple accounts share provider/currency'
  }

  const sortedDays = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
  const cacheReadShare = totals.tokens.total ? totals.tokens.cacheRead / totals.tokens.total : null
  const costView = (row) => ({ ...row, costUsd: row.unpriced ? null : row.costUsd, partialCostUsd: row.unpriced ? row.costUsd : null })
  return {
    schema: SCHEMA,
    generatedAt: new Date(now).toISOString(),
    period: { days, sinceMs: now - days * 86400000, timezone: 'Europe/Moscow' },
    totals: {
      ...totals,
      cacheReadShare,
      costUsd: totals.unpricedRequests ? null : totals.costUsd,
      partialCostUsd: totals.unpricedRequests ? totals.costUsd : null,
    },
    byClass: Object.fromEntries(Object.entries(totals.byClass).map(([cls, row]) => [cls, {
      ...row, costUsd: row.unpriced ? null : row.costUsd, partialCostUsd: row.unpriced ? row.costUsd : null,
    }])),
    byDay: sortedDays.map((d) => ({ ...d, costUsd: d.unpriced ? null : d.costUsd, partialCostUsd: d.unpriced ? d.costUsd : null })),
    byModel: [...byModel.values()].sort((a, b) => b.tokens.total - a.tokens.total).map((m) => ({ ...m, costUsd: m.unpriced ? null : m.costUsd, partialCostUsd: m.unpriced ? m.costUsd : null })),
    sessions: sessionsOut.sort((a, b) => b.tokens.total - a.tokens.total),
    scheduled: {
      ...costView(scheduled),
      share: totals.tokens.total ? scheduled.tokens / totals.tokens.total : null,
      classifier: {
        source: 'docs/tasks/registry.json',
        kind: 'dsh',
        titles: dshTitles(tasks),
        checkedAt: new Date(now).toISOString().slice(0, 10),
      },
    },
    unclassified: {
      ...costView(unclassified),
      share: totals.tokens.total ? unclassified.tokens / totals.tokens.total : null,
    },
    subagents: {
      ...costView(subagents),
      share: totals.tokens.total ? subagents.tokens / totals.tokens.total : null,
    },
    accounts: allAccounts,
  }
}

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return fallback }
}

export function buildSnapshot({ sessionsDir, tasksFile, pricesFile, topupsFile, now = Date.now(), days = 30 } = {}) {
  const prices = parsePrices(existsSync(pricesFile || '') ? readJson(pricesFile, { prices: {} }) : { prices: {} })
  const tasks = existsSync(tasksFile || '') ? readJson(tasksFile, { tasks: [] }) : { tasks: [] }
  const topRows = existsSync(topupsFile || '') ? readJson(topupsFile, []) : []
  const topups = Array.isArray(topRows) ? topRows : Array.isArray(topRows?.topups) ? topRows.topups : []
  let sessions = []
  let allSessions = null
  if (sessionsDir && topups.length) {
    const ranges = readSessionsRanges(sessionsDir, { prices, now, allSinceMs: 0, periodSinceMs: now - days * 86400000 })
    sessions = ranges.period
    allSessions = ranges.all
  } else if (sessionsDir) {
    sessions = readSessions(sessionsDir, { sinceMs: now - days * 86400000, prices, now })
  }
  return aggregate(sessions, { prices, tasks: tasks.tasks || tasks, topups, now, days, accountSessions: allSessions || sessions })
}

export function summarize(snapshot) {
  const t = snapshot?.totals || {}
  return `сессий ${t.sessions ?? 0}, токенов ${t.tokens?.total ?? 0}, стоимость ${t.costUsd == null ? 'нет цены' : '$' + t.costUsd.toFixed(4)}`
}
