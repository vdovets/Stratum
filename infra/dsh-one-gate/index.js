/**
 * Host half of «Один гейт»: runs the local gate module and returns one JSON summary.
 * No model, no network; optional runner injection for tests.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runGate, VERSION } from './gate.mjs'

export const name = 'stratum-one-gate'
export const inject = ['connection']
const ROUTES = '/api/stratum-one-gate'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const runner = typeof config.runner === 'function' ? config.runner : runGate
  const statePath = join(root, 'var', 'one-gate-last.json')
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/one-gate: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const last = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null
        return json({ ok: true, version: VERSION, last })
      } catch { return json({ ok: true, version: VERSION, last: null }) }
    },
  }
  const runRoute = {
    path: `${ROUTES}/run`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body = {}
      try { body = await request.json() } catch { /* пустое тело допустимо */ }
      const only = Array.isArray(body?.only) ? body.only.map(String).slice(0, 20) : undefined
      const skip = Array.isArray(body?.skip) ? body.skip.map(String).slice(0, 20) : undefined
      try {
        const result = await runner({ root, only, skip, timeoutMs: Number(config.timeoutMs) || 180000 })
        const payload = { ok: true, version: VERSION, at: new Date().toISOString(), result }
        try {
          mkdirSync(dirname(statePath), { recursive: true })
          writeFileSync(statePath, JSON.stringify(payload, null, 2) + '\n')
        } catch { /* состояние необязательно */ }
        return json(payload)
      } catch (e) {
        return json({ ok: false, error: 'gate-failed', message: String(e.message || e) }, 500)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/one-gate: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(runRoute), '@stratum/one-gate: запуск')
  ctx.logger?.info?.(`@stratum/one-gate ${VERSION}: маршруты ${ROUTES}/state и /run`)
}
