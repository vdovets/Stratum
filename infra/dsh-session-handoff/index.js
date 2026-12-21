/**
 * Session handoff: deterministic handoff file + prompt pointer for a fresh session.
 * No model calls; reads the latest session log (zstd JSONL), writes a <=40-line
 * handoff into <root>/inbox and returns the prompt to start a new session.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import zlib from 'node:zlib'

export const name = 'stratum-session-handoff'
export const inject = ['connection']
export const VERSION = '0.2.4'
export const HANDOFF_AI_TIMEOUT_MS = 12000
export const HANDOFF_AI_NUM_PREDICT = 80
export const FRESH_PROMPT_TOKENS = 26000
export const DEFAULT_CONTEXT_WINDOW = 1048576
export const CONTEXT_PCT_LIMIT = 65
export const REQUESTS_LIMIT = 25
export const PRESSURE_LIMIT = 80000
export const SAVINGS_LIMIT = 60000
export const CONTEXT_NUDGE_PCT = 50
export const LARGE_WINDOW_MIN = 500000
export const LARGE_WINDOW_NUDGE_TOKENS = 250000
export const LARGE_WINDOW_TIME_TOKENS = 400000
const ROUTES = '/api/stratum-session-handoff'
const SESSION_ID_RE = /^[A-Za-z0-9_-]{3,}$/

function findLogs(dir, needle, out = []) {
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) findLogs(p, needle, out)
    else if ((!needle || p.includes(needle)) && /session\.v4\.jsonl\.zstd$|\.jsonl\.zstd$/.test(e.name)) out.push(p)
  }
  return out
}

export function newestLog(sessionsDir) {
  const out = findLogs(sessionsDir, '')
  return out.map((p) => ({ p, m: statSync(p).mtimeMs })).sort((a, b) => b.m - a.m)[0]?.p || ''
}

function readLog(file) {
  const buf = readFileSync(file)
  const text = /\.zstd$/.test(file) ? zlib.zstdDecompressSync(buf).toString('utf8') : buf.toString('utf8')
  return text.split('\n').filter(Boolean)
}

function messageText(ev) {
  const content = ev?.data?.content ?? ev?.data?.message?.content ?? ev?.data?.message?.blocks ?? ev?.content ?? []
  if (typeof content === 'string') return content
  return (Array.isArray(content) ? content : []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n')
}

function short(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function round1(n) { return Math.round(n * 10) / 10 }

export function sessionBudget({ usage = null, contextWindow = DEFAULT_CONTEXT_WINDOW, requests = 0 } = {}) {
  const cw = Number(contextWindow) > 0 ? Number(contextWindow) : DEFAULT_CONTEXT_WINDOW
  const input = num(usage?.inputTokens)
  const cacheRead = num(usage?.cacheReadTokens)
  const cacheWrite = num(usage?.cacheWriteTokens)
  const pressure = input + cacheRead + cacheWrite
  const rawPct = cw > 0 ? (pressure / cw) * 100 : 0
  const savingsPerStep = Math.max(0, pressure - FRESH_PROMPT_TOKENS)
  const savingsNext5 = savingsPerStep * 5
  const largeWindow = cw >= LARGE_WINDOW_MIN
  const contextTime = rawPct >= CONTEXT_PCT_LIMIT || (largeWindow && pressure >= LARGE_WINDOW_TIME_TOKENS)
  const requestsTime = Number(requests) >= REQUESTS_LIMIT && pressure >= PRESSURE_LIMIT
  const savingsWorth = savingsPerStep >= SAVINGS_LIMIT
  const reminder = rawPct >= CONTEXT_PCT_LIMIT || requestsTime || savingsWorth
  const nudge = rawPct >= CONTEXT_NUDGE_PCT || (largeWindow && pressure >= LARGE_WINDOW_NUDGE_TOKENS)
  const verdict = contextTime || requestsTime ? 'time' : nudge ? 'nudge' : savingsWorth ? 'savings' : 'ok'
  const reason = contextTime
    ? (rawPct >= CONTEXT_PCT_LIMIT ? 'context' : 'window-tokens')
    : requestsTime ? 'requests'
      : nudge ? (rawPct >= CONTEXT_NUDGE_PCT ? 'context-nudge' : 'window-tokens-nudge')
        : savingsWorth ? 'savings' : ''
  const thresholdPct = largeWindow
    ? Math.min(CONTEXT_PCT_LIMIT, Math.round((LARGE_WINDOW_TIME_TOKENS / cw) * 100))
    : CONTEXT_PCT_LIMIT
  return {
    pressure,
    contextWindow: cw,
    contextPct: round1(rawPct),
    cachePct: pressure > 0 ? round1((cacheRead / pressure) * 100) : 0,
    savingsPerStep,
    savingsNext5,
    reminder,
    nudge,
    verdict,
    reason,
    thresholdPct,
    largeWindowTimeTokens: LARGE_WINDOW_TIME_TOKENS,
  }
}

export function summarizeSession(file) {
  const users = []
  const assistants = []
  let requests = 0
  let title = ''
  let usage = null
  let contextWindow = DEFAULT_CONTEXT_WINDOW
  for (const line of readLog(file)) {
    let ev; try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'request/header') requests += 1
    if (ev.type === 'request/context') {
      const cw = Number(ev.data?.contextWindow)
      if (cw > 0) contextWindow = cw
    }
    if (ev.type === 'user/message') {
      const t = messageText(ev).trim()
      if (t) users.push(t)
      if (!title) title = short(t, 72)
    }
    if (ev.type === 'assistant/message') {
      const t = messageText(ev).trim()
      if (t) assistants.push(t)
      if (ev.data?.usage && typeof ev.data.usage === 'object') usage = ev.data.usage
    }
    if (ev.type === 'session/title' || ev.type === 'title/set') {
      const t = ev.data?.title || ev.data?.text || ''
      if (t) title = short(t, 72)
    }
  }
  const budget = sessionBudget({ usage, contextWindow, requests })
  return { title, users, assistants, requests, messages: users.length, usage, ...budget }
}

export function openDebts(root) {
  try {
    return readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
      .split('\n').filter((l) => /^\s*-\s*\[ \]/.test(l)).slice(-4).map((l) => short(l, 180))
  } catch { return [] }
}

export function errText(e) {
  try { return String(e && typeof e === 'object' ? (e.message ?? e.code ?? 'error') : e) } catch { return 'error' }
}

function readLocalAiSettings(root) {
  const out = { localAiEnabled: true, localAiHandoff: false }
  try {
    const j = JSON.parse(readFileSync(join(root, 'var', 'token-tweaks.json'), 'utf8'))
    if (typeof j.localAiEnabled === 'boolean') out.localAiEnabled = j.localAiEnabled
    if (typeof j.localAiHandoff === 'boolean') out.localAiHandoff = j.localAiHandoff
  } catch { /* defaults: handoff AI выключен */ }
  return out
}

export async function polishHandoff(root, user, assistant, { timeoutMs = HANDOFF_AI_TIMEOUT_MS, url = process.env.OLLAMA_URL || 'http://172.20.0.1:11434', fetchImpl = fetch, force = false } = {}) {
  const settings = readLocalAiSettings(root)
  if (!force && (!settings.localAiEnabled || !settings.localAiHandoff)) return { ok: false, reason: 'disabled-by-toggle' }
  if (!String(user || assistant || '').trim()) return { ok: false, reason: 'empty' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(100, Number(timeoutMs) || HANDOFF_AI_TIMEOUT_MS))
  try {
    const res = await fetchImpl(String(url).replace(/\/$/, '') + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.LOCAL_AI_MODEL || 'qwen2.5:1.5b-instruct',
        stream: false,
        options: { num_predict: HANDOFF_AI_NUM_PREDICT, temperature: 0.2 },
        messages: [
          { role: 'system', content: 'Ты — краткий помощник по передаче работы. Верни 2–3 предложения по-русски, только факты из текста, без выдумок.' },
          { role: 'user', content: 'Прошлая просьба: ' + short(user, 1200) + '\nОтвет: ' + short(assistant, 1600) + '\nСократи для новой сессии.' },
        ],
      }),
    })
    if (!res.ok) throw new Error('ollama HTTP ' + res.status)
    const j = await res.json()
    const text = short(j?.message?.content, 500)
    if (!text) throw new Error('empty answer')
    return { ok: true, text }
  } catch (e) {
    return { ok: false, reason: 'ollama:' + errText(e).slice(0, 140) }
  } finally { clearTimeout(timer) }
}

export async function makeHandoff({ root = process.cwd(), sessionsDir = '/root/.dsh/sessions', sessionId = '', now = new Date(), localAi = undefined, ollamaUrl = undefined, localAiTimeoutMs = HANDOFF_AI_TIMEOUT_MS, localAiFetch = fetch } = {}) {
  if (sessionId && !SESSION_ID_RE.test(sessionId)) throw new Error('bad-session')
  const file = sessionId ? findLogs(sessionsDir, sessionId)[0] || '' : newestLog(sessionsDir)
  if (!file) throw new Error('session-log-not-found')
  const s = summarizeSession(file)
  const lastUser = short(s.users[s.users.length - 1] || '', 600)
  let lastAssistant = short(s.assistants[s.assistants.length - 1] || '', 1200)
  const debts = openDebts(root)
  let ai = { used: false, fallback: true, reason: 'disabled-by-option' }
  if (localAi !== false) {
    const polished = await polishHandoff(root, lastUser, lastAssistant, { timeoutMs: localAiTimeoutMs, url: ollamaUrl, fetchImpl: localAiFetch, force: localAi === true })
    if (polished.ok) { lastAssistant = polished.text; ai = { used: true, fallback: false } }
    else ai = { used: false, fallback: true, reason: polished.reason }
  }
  const stamp = now.toISOString().replace(/[:.]/g, '').slice(0, 15)
  const rel = `inbox/handoff-${stamp}.md`
  const lines = [
    '---',
    `topic: ${s.title || 'Передача сессии'}`,
    `date: ${now.toISOString().slice(0, 10)}`,
    `fromSession: ${sessionId || 'newest'}`,
    '---',
    '# Передача сессии',
    '',
    '## Последняя просьба',
    lastUser || '(не найдена)',
    '',
    '## Что сделано',
    lastAssistant || '(нет ответа ассистента)',
    '',
    '## Открытые долги',
    ...(debts.length ? debts : ['- нет записанных открытых долгов']),
    '',
    '## Дальше',
    'Продолжи с этого места; не тащи старый контекст. 1 вопрос = 1–3 шага;',
    'механику — скриптом, итог — файлом. Проверь свежие файлы и долги.',
    '',
  ]
  const out = lines.slice(0, 40).join('\n')
  const abs = join(root, rel)
  mkdirSync(join(root, 'inbox'), { recursive: true })
  writeFileSync(abs, out)
  return { path: rel, abs, summary: { title: s.title, messages: s.messages, requests: s.requests }, prompt: `Прочитай ${abs} и продолжай`, lines: out.split('\n').length, localAi: ai }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const sessionsDir = String(config.sessionsDir || '/root/.dsh/sessions')
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/session-handoff: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      let url; try { url = new URL(request.url, 'http://localhost') } catch { return json({ ok: false, error: 'bad-url' }, 400) }
      const sessionId = url.searchParams.get('session') || ''
      if (sessionId && !SESSION_ID_RE.test(sessionId)) return json({ ok: false, error: 'bad-session' }, 400)
      try {
        const file = sessionId ? findLogs(sessionsDir, sessionId)[0] || '' : newestLog(sessionsDir)
        if (!file) return json({ ok: true, sessionId, messages: 0, requests: 0, ...sessionBudget(), reminder: false })
        const s = summarizeSession(file)
        return json({ ok: true, sessionId, title: s.title, messages: s.messages, requests: s.requests, pressure: s.pressure, contextWindow: s.contextWindow, contextPct: s.contextPct, cachePct: s.cachePct, savingsPerStep: s.savingsPerStep, savingsNext5: s.savingsNext5, reminder: s.reminder, nudge: s.nudge, verdict: s.verdict, reason: s.reason, thresholdPct: s.thresholdPct, largeWindowTimeTokens: s.largeWindowTimeTokens })
      } catch { return json({ ok: true, sessionId, messages: 0, requests: 0, ...sessionBudget(), reminder: false }) }
    },
  }
  const makeRoute = {
    path: `${ROUTES}/make`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body; try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      try {
        const res = await makeHandoff({ root, sessionsDir, sessionId: String(body?.sessionId || '') })
        return json({ ok: true, version: VERSION, ...res })
      } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/session-handoff: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(makeRoute), '@stratum/session-handoff: handoff')
  ctx.logger?.info?.(`@stratum/session-handoff ${VERSION}: маршруты ${ROUTES}/state и /make`)
}
