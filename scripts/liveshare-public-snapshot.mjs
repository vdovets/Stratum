#!/usr/bin/env node
/**
 * @file scripts/liveshare-public-snapshot.mjs
 * @role Публичный read-only снимок любой сессии DSH для внешних читателей (Perplexity и др.):
 *       HTML/TXT/JSON в `var/liveshare-relay/data/public/<token>` (relay отдаёт без входа
 *       по `/__liveshare/public/<token>`), TTL, список и отзыв токенов.
 * @usage node scripts/liveshare-public-snapshot.mjs --sessions [подстрока]
 *        node scripts/liveshare-public-snapshot.mjs --session <id|часть id|часть названия> [--title "..."] [--ttl-hours 168] [--json]
 *        node scripts/liveshare-public-snapshot.mjs --list | --revoke <token|all> | --revoke-session <id|часть названия> | --prune
 * @invariants 0 ИИ; секреты (пароли relay, токен Portainer, присваивания password=/token=) маскируются
 *       и не печатаются; снимок только текст реплик user/assistant, без файлов и вывода инструментов;
 *       отзыв — удаление файлов (ссылка → 404); по TTL — 410. Патч relay: infra/liveshare-relay/patches/public-snapshot.patch.
 */
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dshClient } from './lib/dsh-api.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUB = process.env.LIVESHARE_PUBLIC_DIR || path.join(ROOT, 'var', 'liveshare-relay', 'data', 'public')
export const BASE = (process.env.LIVESHARE_PUBLIC_BASE || 'https://liveshare.offlinenet.io/__liveshare/public/').replace(/\/+$/, '') + '/'
const args = process.argv.slice(2)
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const has = (name) => args.includes(name)
const fail = (msg) => { console.error('liveshare-public-snapshot: ' + msg); process.exit(1) }

const fmt = (ms) => new Date(ms).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', hour12: false })

function readMetaFiles() {
  if (!existsSync(PUB)) return []
  return readdirSync(PUB).filter((f) => f.endsWith('.json')).map((f) => {
    try { return JSON.parse(readFileSync(path.join(PUB, f), 'utf8')) } catch { return null }
  }).filter(Boolean)
}
function pruneExpired() {
  let n = 0
  for (const m of readMetaFiles()) {
    if (typeof m.expiresAt === 'number' && m.expiresAt <= Date.now()) {
      for (const ext of ['html', 'txt', 'json']) { try { unlinkSync(path.join(PUB, `${m.token}.${ext}`)) } catch {} }
      n++
    }
  }
  return n
}
function deleteToken(token) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return false
  let any = false
  for (const ext of ['html', 'txt', 'json']) {
    try { unlinkSync(path.join(PUB, `${token}.${ext}`)); any = true } catch {}
  }
  return any
}

const ref = arg('--session')
let api = null
async function client() { if (!api) api = (await dshClient()).api; return api }

/** Сессии из DSH: id, название (projections.values.title), обновление, запущена. */
async function listSessions() {
  const a = await client()
  const l = await a.listSessions()
  const arr = Array.isArray(l) ? l : l?.items || l?.sessions || l?.value || []
  const parentOf = new Map()
  for (const s of arr) {
    const cat = s.projections?.values?.subagentCatalog
    if (Array.isArray(cat)) for (const c of cat) if (c && c.id) parentOf.set(c.id, { parentId: s.sessionId || s.id, mode: c.mode || 'unknown' })
  }
  return arr.map((s) => {
    const v = s.projections?.values || {}
    const id = s.sessionId || s.id
    const sub = v.subagent
    const p = parentOf.get(id)
    return {
      id,
      title: v.title || s.title || '',
      updatedAt: Number(s.updatedAt) || 0,
      running: !!s.running,
      isSubagent: !!sub,
      subagentMode: sub?.mode || p?.mode || 'unknown',
      parentId: p?.parentId || '',
      label: sub?.label || '',
    }
  }).filter((s) => s.id)
}

/** Разрешить ссылку на сессию: точный id, префикс id (≥4) или часть названия. */
function resolveSession(list, q) {
  if (!q) return undefined
  const byId = list.find((s) => s.id === q)
  if (byId) return byId
  if (q.length < 4) return undefined
  const ql = q.toLowerCase()
  const hits = list.filter((s) => s.id.startsWith(q) || (s.title && s.title.toLowerCase().includes(ql)))
  if (hits.length === 0) return undefined
  if (hits.length > 1) {
    fail(`неоднозначно «${q}» (${hits.length}): ` + hits.slice(0, 8).map((s) => `${s.id} "${s.title}"`).join('; '))
  }
  return hits[0]
}

if (has('--sessions')) {
  const list = await listSessions()
  const q = arg('--sessions')
  const shown = (q ? list.filter((s) => s.id === q || s.id.includes(q) || s.title.toLowerCase().includes(q.toLowerCase())) : list)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60)
  for (const s of shown) console.log(`${s.id}\t${s.title || '(без названия)'}\t${s.running ? 'running' : ''}\t${s.updatedAt ? fmt(s.updatedAt) : ''}${s.isSubagent ? '\tподсессия → родитель ' + (s.parentId ? s.parentId.slice(0, 20) + '…' : '?') : ''}`)
  console.log(`-- всего ${list.length}, показано ${shown.length}`)
  process.exit(0)
}
if (has('--list')) {
  const now = Date.now()
  const metas = readMetaFiles().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  for (const m of metas) console.log(`${m.token}\t${m.sessionId}\t${JSON.stringify(m.title || '')}\tдо ${fmt(m.expiresAt)}\t${m.expiresAt > now ? 'active' : 'expired'}`)
  console.log(`-- токенов ${metas.length}, активных ${metas.filter((m) => m.expiresAt > now).length}`)
  process.exit(0)
}
if (has('--prune')) { console.log('prune:', pruneExpired(), 'шт.') ; process.exit(0) }
if (has('--revoke')) {
  const t = arg('--revoke')
  if (t === 'all') {
    let n = 0
    for (const m of readMetaFiles()) if (deleteToken(m.token)) n++
    console.log('revoked:', n, 'шт.')
    process.exit(0)
  }
  if (!t || !deleteToken(t)) fail('токен не найден или неверный формат')
  console.log('revoked', t)
  process.exit(0)
}
if (has('--revoke-session')) {
  const q = arg('--revoke-session')
  if (!q) fail('нет значения --revoke-session')
  const list = await listSessions()
  const s = resolveSession(list, q) || { id: q }
  const metas = readMetaFiles().filter((m) => m.sessionId === s.id)
  let n = 0
  for (const m of metas) if (deleteToken(m.token)) n++
  console.log('revoked-session:', s.id, '—', n, 'шт.')
  process.exit(0)
}

// --- создание снимка -------------------------------------------------------
if (!ref) fail('укажите --session <id|часть id|часть названия> или --sessions/--list')
const list = await listSessions()
const sess = resolveSession(list, ref)
if (!sess) fail(`сессия не найдена: «${ref}» (посмотрите --sessions)`)
const SID = sess.id
const TITLE = arg('--title', '')
const ttlHours = Math.min(720, Math.max(1, Number(arg('--ttl-hours', '168')) || 168))
const a = await client()
const address = sess.isSubagent
  ? { kind: 'subagent', parentSessionId: sess.parentId, childSessionId: SID, mode: sess.subagentMode }
  : { kind: 'session', sessionId: SID }
if (sess.isSubagent && !sess.parentId) fail(`подсессия ${SID}: родитель не найден в списке сессий`)

const events = []
let beforeSeq
for (let page = 0; page < 300; page++) {
  const req = { address, maxMessages: 500 }
  if (beforeSeq !== undefined) req.beforeSeq = beforeSeq
  const p = await a.call('session/events', { request: req })
  const recs = p.records || []
  for (const r of recs) { const e = r.event || r; if (e && typeof e.seq === 'number') events.push(e) }
  if (!p.hasMore || recs.length === 0) break
  const seqs = recs.map((r) => (r.event || r).seq).filter((x) => typeof x === 'number')
  if (!seqs.length) break
  const oldest = Math.min(...seqs)
  if (beforeSeq !== undefined && oldest >= beforeSeq) break
  beforeSeq = oldest
}
events.sort((x, y) => x.seq - y.seq)
const uniq = []
for (const e of events) if (!uniq.length || e.seq > uniq[uniq.length - 1].seq) uniq.push(e)

const textOf = (content) => {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : ''
  const out = []
  for (const c of content) {
    if (!c) continue
    if (c.type === 'text' && typeof c.text === 'string') out.push(c.text)
    else if (c.type === 'image' || c.type === 'image_url') out.push('[вложение: изображение]')
    else if (c.type === 'file' || c.type === 'attachment') out.push('[вложение: файл]')
  }
  return out.join('\n')
}
const msgs = []
for (const e of uniq) {
  if (e.type === 'user/message') {
    const t = textOf(e.data?.content).trim()
    if (t) msgs.push({ role: 'user', time: e.time, text: t })
  } else if (e.type === 'assistant/message') {
    const t = textOf(e.data?.message?.content).trim()
    if (t) msgs.push({ role: 'assistant', time: e.time, text: t })
  }
}
if (msgs.length === 0) fail(`в сессии ${SID} нет текстовых сообщений для снимка`)

// Маскируем известные секреты (значения не печатаем) и присваивания password=/token=.
const secrets = []
try {
  const creds = readFileSync(path.join(ROOT, 'secrets', 'liveshare-relay', 'credentials.txt'), 'utf8')
  for (const m of creds.matchAll(/^[^:\n]+:\s*(\S+)\s*$/gm)) if (m[1] && m[1].length >= 6) secrets.push(m[1])
} catch {}
for (const f of ['/run/secrets/portainer-token', path.join(ROOT, 'secrets', 'gh-token')]) {
  try { const v = readFileSync(f, 'utf8').trim(); if (v.length >= 6) secrets.push(v) } catch {}
}
const clean = (s) => {
  let out = s
  for (const sec of secrets) out = out.split(sec).join('[секрет скрыт]')
  return out.replace(/((?:password|пароль|token|api[_-]?key|secret|authorization)\s*[:=]\s*)([^\s"'`]+)/gi, '$1[скрыто]')
}

const tok = randomBytes(18).toString('base64url')
const now = Date.now()
const expiresAt = now + ttlHours * 3600 * 1000
const safeTitle = clean(TITLE || sess.title || 'Сессия DSH')
const date = fmt(now)
const expiresStr = fmt(expiresAt)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pageUrl = BASE + tok
let html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(safeTitle)} — снимок сессии</title><style>body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;line-height:1.5;color:#111}h1{font-size:22px}h2{font-size:15px;color:#555;font-weight:normal}.msg{margin:14px 0;padding:10px 12px;border-left:3px solid #ccc;white-space:pre-wrap;word-break:break-word}.user{border-color:#2563eb;background:#f5f8ff}.assistant{border-color:#16a34a;background:#f6fbf6}.meta{color:#555;font-size:13px}footer{margin-top:24px;color:#777;font-size:12px}</style></head><body><h1>${esc(safeTitle)}</h1><p class="meta">Снимок сессии DSH (${esc(SID)}) на ${esc(date)} MSK. Сообщений: ${msgs.length}. Ссылка действует до ${esc(expiresStr)} MSK, только чтение, без исходных файлов и вложений.</p>`
let txt = `# ${safeTitle}\n\nСнимок сессии DSH (${SID}) на ${date} MSK. Сообщений: ${msgs.length}. Ссылка действует до ${expiresStr} MSK, только чтение, без исходных файлов и вложений.\n\n`
for (const m of msgs) {
  const t = clean(m.text)
  const who = m.role === 'user' ? 'Пользователь' : 'Ассистент'
  html += `<div class="msg ${m.role}"><div class="meta">${who} · ${esc(fmt(m.time))} MSK</div>${esc(t)}</div>\n`
  txt += `## ${who} — ${fmt(m.time)} MSK\n\n${t}\n\n`
}
html += `<footer>Статический снимок для внешних читателей. Отозван/истёк — ссылка открываться перестанет.</footer></body></html>`
txt += `---\nСтатический снимок для внешних читателей. Ссылка действует до ${expiresStr} MSK.\n`

mkdirSync(PUB, { recursive: true, mode: 0o755 })
const pruned = pruneExpired()
writeFileSync(path.join(PUB, `${tok}.html`), html, { mode: 0o644 })
writeFileSync(path.join(PUB, `${tok}.txt`), txt, { mode: 0o644 })
writeFileSync(path.join(PUB, `${tok}.json`), JSON.stringify({ token: tok, sessionId: SID, title: safeTitle, messages: msgs.length, createdAt: now, expiresAt }), { mode: 0o644 })

if (has('--json')) {
  console.log(JSON.stringify({ sessionId: SID, title: safeTitle, messages: msgs.length, token: tok, html: pageUrl, txt: pageUrl + '.txt', expiresAt, expires: expiresStr, pruned }))
} else {
  console.log('session:', SID, JSON.stringify(safeTitle), '| сообщений:', msgs.length, '| истёкших подчищено:', pruned)
  console.log('html:', pageUrl)
  console.log('txt :', pageUrl + '.txt')
  console.log('токен:', tok, '| действует до', expiresStr, 'MSK | отзыв: --revoke', tok)
}
