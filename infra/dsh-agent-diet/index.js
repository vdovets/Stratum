/** Host half of AGENTS diet: same-origin state route for the weekly guard. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyzeAgents, buildReport, historySizes } from './core.mjs'

export const name = 'stratum-agent-diet'
export const inject = ['connection']
const ROUTES = '/api/stratum-agent-diet'
const VERSION = '0.1.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/agent-diet: нет ctx.connection.fetch — маршрут не зарегистрирован')
    return
  }
  const route = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      const path = join(root, 'AGENTS.md')
      if (!existsSync(path)) return json({ ok: false, error: 'no-agents', message: 'нет AGENTS.md' }, 404)
      const a = analyzeAgents(readFileSync(path, 'utf8'))
      return json({ ok: true, version: VERSION, analysis: a, report: buildReport(a, historySizes({ root })) })
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(route), '@stratum/agent-diet: состояние')
  ctx.logger?.info?.(`@stratum/agent-diet: маршрут ${ROUTES}/state`)
}
