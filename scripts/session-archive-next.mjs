#!/usr/bin/env node
/**
 * На `(архив)` (по решению владельца 21.12): создать новую сессию с промтом,
 * поставить текущую в архив с задержкой (чтобы ответ `ок` успел уйти).
 * Секреты не читает и не печатает; API — из scripts/lib/dsh-api.mjs.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { resolve, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_DELAY = 15
const SESSION = /^session-[a-z0-9-]+$/i

export function buildArchivePrompt(handoff = '') {
  const path = String(handoff || '').trim()
  if (path) return `Прочитай ${path} и продолжай.`
  return 'Продолжи работу в /workspace: прочитай AGENTS.md и docs/program/plan.json.'
}

export function parseArgs(argv = []) {
  const out = { session: process.env.DSH_SESSION_ID || '', handoff: '', prompt: '', title: '', delay: DEFAULT_DELAY, dryRun: false, archiveOnly: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => { const v = argv[i + 1]; if (v === undefined) throw new Error(`нет значения для ${a}`); i += 1; return v }
    if (a === '--session') out.session = next()
    else if (a === '--handoff') out.handoff = next()
    else if (a === '--prompt') out.prompt = next()
    else if (a === '--title') out.title = next()
    else if (a === '--delay') out.delay = Number(next())
    else if (a === '--dry-run') out.dryRun = true
    else if (a === '--archive-only') out.archiveOnly = true
    else throw new Error(`неизвестный аргумент: ${a}`)
  }
  if (!Number.isFinite(out.delay) || out.delay < 0 || out.delay > 3600) throw new Error('--delay: 0..3600 секунд')
  if (out.session && !SESSION.test(out.session)) throw new Error('неверный id сессии')
  if (out.handoff) {
    const root = process.cwd()
    const abs = resolve(root, out.handoff)
    const rel = relative(root, abs).split(sep).join('/')
    if (rel.startsWith('..') || !/^(docs\/sessions|inbox\/handoff)\/[A-Za-z0-9_./-]+\.md$/.test(rel)) throw new Error('handoff только docs/sessions/*.md или inbox/handoff/*.md')
    if (!existsSync(abs)) throw new Error(`handoff не найден: ${rel}`)
    out.handoff = rel
  }
  return out
}

export async function ensureWorkspace(api, path = '/workspace') {
  if (!api || typeof api.call !== 'function') throw new Error('нет API DSH (api.call) для workspace/create')
  const res = await api.call('workspace/create', { request: { path } })
  const ws = res && (res.workspace || res)
  const workspaceId = ws && ws.workspaceId
  if (typeof workspaceId !== 'string' || workspaceId === '') throw new Error('workspace/create не вернул workspaceId')
  return workspaceId
}

export async function createNextSession({ api, sessionId, prompt, title = '', delay = DEFAULT_DELAY, scheduleArchive, workspacePath = '/workspace' }) {
  if (!SESSION.test(String(sessionId || ''))) throw new Error('неверный id сессии')
  if (!api || typeof api.createSession !== 'function') throw new Error('нет API сессий')
  // Сессия должна сразу принадлежать рабочему пространству /workspace: session/create с
  // cwd членства не создаёт (остаётся «Разгруппировано»), привязка — только через workspaceId.
  const workspaceId = await ensureWorkspace(api, workspacePath)
  const created = await api.createSession({ workspaceId })
  const raw = created && (created.sessionId || created)
  const newSessionId = typeof raw === 'string' ? raw : ''
  if (!SESSION.test(newSessionId) || newSessionId === sessionId) throw new Error('session/create не вернул новую сессию')
  const text = String(prompt || buildArchivePrompt())
  if (title && typeof api.rename === 'function') await api.rename(newSessionId, title)
  if (typeof api.prompt !== 'function') throw new Error('нет API prompt')
  await api.prompt({ sessionId: newSessionId, requestId: randomUUID(), text })
  if (typeof scheduleArchive !== 'function') throw new Error('нет планировщика архива')
  await scheduleArchive({ sessionId, delay })
  return { ok: true, sessionId, newSessionId, prompt: text, delay, link: `https://dsh.invalid/?session=${encodeURIComponent(newSessionId)}` }
}

export async function archiveNow({ api, sessionId, delay = 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  if (!SESSION.test(String(sessionId || ''))) throw new Error('неверный id сессии')
  if (delay > 0) await sleep(delay * 1000)
  await api.call('workspace/archiveSession', { request: { sessionId, stopActivity: true } })
  return { ok: true, sessionId, at: new Date().toISOString() }
}

function spawnArchiveWorker(sessionId, delay) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--archive-only', '--session', sessionId, '--delay', String(delay)], { detached: true, stdio: 'ignore' })
  child.unref()
  return { ok: true, scheduled: true, delay, pid: child.pid || null }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.session) throw new Error('нужен --session или DSH_SESSION_ID')
  if (opts.archiveOnly) {
    const { dshClient } = await import('./lib/dsh-api.mjs')
    const { api } = await dshClient()
    const result = await archiveNow({ api, sessionId: opts.session, delay: opts.delay })
    try {
      mkdirSync(resolve(process.cwd(), 'var'), { recursive: true })
      writeFileSync(resolve(process.cwd(), 'var', 'session-archive-next.json'), JSON.stringify(result, null, 1))
    } catch { /* журнал необязателен */ }
    console.log(JSON.stringify(result))
    return
  }
  const prompt = opts.prompt || buildArchivePrompt(opts.handoff)
  if (opts.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, sessionId: opts.session, prompt, delay: opts.delay, handoff: opts.handoff || null }, null, 1))
    return
  }
  const { dshClient } = await import('./lib/dsh-api.mjs')
  const { api } = await dshClient()
  const result = await createNextSession({
    api, sessionId: opts.session, prompt, title: opts.title, delay: opts.delay,
    scheduleArchive: ({ sessionId, delay }) => spawnArchiveWorker(sessionId, delay),
  })
  console.log(JSON.stringify(result, null, 1))
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((e) => { console.error(String(e && e.message || e)); process.exitCode = 1 })
}
