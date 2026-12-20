/**
 * Host half of «Красное окно»: same-origin routes for the client panel.
 * No secrets, no network; only computes a deterministic answer from the request text.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { buildWindow, formatWindow } from './core.mjs'

export const name = 'stratum-no-ai-window'
export const inject = ['connection']
const ROUTES = '/api/stratum-no-ai'
const VERSION = '0.2.2'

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
    return Number(pick(JSON.parse(readFileSync(join(root, 'docs', 'tasks', 'savings-baseline.json'), 'utf8')))) || undefined
  } catch { return undefined }
}
const avgPrompt = (root) => baselineNumber(root, (b) => b.totals?.avgPrompt)
const newSessionPrompt = (root) => baselineNumber(root, (b) => b.newSessionPrompt)

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const statePath = join(root, 'var', 'no-ai', 'last.json')
  const saveState = (request, window) => {
    try {
      mkdirSync(dirname(statePath), { recursive: true })
      writeFileSync(statePath, JSON.stringify({ request, window, at: new Date().toISOString() }, null, 2) + '\n')
    } catch { /* состояние — необязательное */ }
  }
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
      const window = buildWindow(text, { avgPrompt: avgPrompt(root), newSessionPrompt: newSessionPrompt(root) })
      saveState(text, window)
      const stepHint = stepSummaryEnabled(root)
        ? '\n\nБез ИИ (шаг): в плане — пункт про анализ без ИИ, в конце ответа — строка «Без ИИ: …» (что и как сделано без ИИ / что можно было скриптом).'
        : ''
      const injected = notice(`Красное окно (авто, без ИИ):\n${formatWindow(window)}${stepHint}`, 'Красное окно без ИИ')
      if (agent) injectedFor.set(agent, user)
      return { ...decision, messages: [...decision.messages, injected] }
    }, { prepend: true })
  }
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/no-ai-window: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const saved = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null
        return json({ ok: true, version: VERSION, window: saved?.window || null, request: saved?.request || '' })
      } catch {
        return json({ ok: true, version: VERSION, window: null, request: '' })
      }
    },
  }
  const checkRoute = {
    path: `${ROUTES}/check`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400) }
      const text = String(body?.request || '').trim().slice(0, 8000)
      if (!text) return json({ ok: false, error: 'empty', message: 'нужен текст просьбы' }, 400)
      const window = buildWindow(text, { avgPrompt: avgPrompt(root) })
      const payload = { ok: true, version: VERSION, request: text, window, text: formatWindow(window), at: new Date().toISOString() }
      saveState(text, window)
      return json(payload)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/no-ai-window: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(checkRoute), '@stratum/no-ai-window: проверка')
  ctx.logger?.info?.(`@stratum/no-ai-window: маршруты ${ROUTES}/state и /check`)
}
