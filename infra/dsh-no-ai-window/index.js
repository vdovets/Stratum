/**
 * Host half of «Красное окно»: same-origin routes for the client panel.
 * No secrets, no network; only computes a deterministic answer from the request text.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { buildWindow, formatWindow } from './core.mjs'

export const name = 'stratum-no-ai-window'
export const inject = ['connection']
const ROUTES = '/api/stratum-no-ai'
const VERSION = '0.1.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function avgPrompt(root) {
  try {
    return Number(JSON.parse(readFileSync(join(root, 'docs', 'tasks', 'savings-baseline.json'), 'utf8')).totals?.avgPrompt) || undefined
  } catch {
    return undefined
  }
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const statePath = join(root, 'var', 'no-ai', 'last.json')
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
      try {
        mkdirSync(dirname(statePath), { recursive: true })
        writeFileSync(statePath, JSON.stringify({ request: text, window, at: payload.at }, null, 2) + '\n')
      } catch { /* состояние — необязательное */ }
      return json(payload)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/no-ai-window: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(checkRoute), '@stratum/no-ai-window: проверка')
  ctx.logger?.info?.(`@stratum/no-ai-window: маршруты ${ROUTES}/state и /check`)
}
