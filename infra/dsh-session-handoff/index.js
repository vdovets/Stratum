/**
 * Session handoff: deterministic handoff file + prompt pointer for a fresh session.
 * No model calls; reads the latest session log (zstd JSONL), writes a <=40-line
 * handoff into <root>/inbox and returns the prompt to start a new session.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import zlib from 'node:zlib'

export const name = 'stratum-session-handoff'
export const inject = ['connection']
export const VERSION = '0.1.0'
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
  const content = ev?.data?.message?.content || ev?.data?.message?.blocks || ev?.content || []
  if (typeof content === 'string') return content
  return (Array.isArray(content) ? content : []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n')
}

function short(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

export function summarizeSession(file) {
  const users = []
  const assistants = []
  let requests = 0
  let title = ''
  for (const line of readLog(file)) {
    let ev; try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'request/header') requests += 1
    if (ev.type === 'user/message') {
      const t = messageText(ev).trim()
      if (t) users.push(t)
      if (!title) title = short(t, 72)
    }
    if (ev.type === 'assistant/message') {
      const t = messageText(ev).trim()
      if (t) assistants.push(t)
    }
    if (ev.type === 'session/title' || ev.type === 'title/set') {
      const t = ev.data?.title || ev.data?.text || ''
      if (t) title = short(t, 72)
    }
  }
  return { title, users, assistants, requests, messages: users.length }
}

export function openDebts(root) {
  try {
    return readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
      .split('\n').filter((l) => /^\s*-\s*\[ \]/.test(l)).slice(-4).map((l) => short(l, 180))
  } catch { return [] }
}

export function makeHandoff({ root = process.cwd(), sessionsDir = '/root/.dsh/sessions', sessionId = '', now = new Date() } = {}) {
  if (sessionId && !SESSION_ID_RE.test(sessionId)) throw new Error('bad-session')
  const file = sessionId ? findLogs(sessionsDir, sessionId)[0] || '' : newestLog(sessionsDir)
  if (!file) throw new Error('session-log-not-found')
  const s = summarizeSession(file)
  const lastUser = short(s.users[s.users.length - 1] || '', 600)
  const lastAssistant = short(s.assistants[s.assistants.length - 1] || '', 1200)
  const debts = openDebts(root)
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
  const shown = relative(root, abs).startsWith('.') ? abs : `/${root.replace(/\/$/, '')}/${rel}`
  return { path: rel, abs, summary: { title: s.title, messages: s.messages, requests: s.requests }, prompt: `Прочитай ${shown} и продолжай`, lines: out.split('\n').length }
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
        if (!file) return json({ ok: true, sessionId, messages: 0, requests: 0, reminder: true })
        const s = summarizeSession(file)
        return json({ ok: true, sessionId, title: s.title, messages: s.messages, requests: s.requests, reminder: s.messages >= 3 || s.requests >= 12 })
      } catch { return json({ ok: true, sessionId, messages: 0, requests: 0, reminder: true }) }
    },
  }
  const makeRoute = {
    path: `${ROUTES}/make`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body; try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      try {
        const res = makeHandoff({ root, sessionsDir, sessionId: String(body?.sessionId || '') })
        return json({ ok: true, version: VERSION, ...res })
      } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/session-handoff: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(makeRoute), '@stratum/session-handoff: handoff')
  ctx.logger?.info?.(`@stratum/session-handoff ${VERSION}: маршруты ${ROUTES}/state и /make`)
}
