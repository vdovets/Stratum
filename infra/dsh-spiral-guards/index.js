/** Host half of @stratum/spiral-guards: read-only route over scripts/guard-facts.mjs. */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

export const name = 'stratum-spiral-guards'
export const inject = ['connection']
const ROUTES = '/api/stratum-spiral-guards'
const VERSION = '0.1.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Run the deterministic facts script in the project root; no network, no model. */
export function guardFacts({ root = process.cwd(), card = '', session = '' } = {}) {
  const args = [join(root, 'scripts', 'guard-facts.mjs'), '--json']
  if (card) args.push('--card', card)
  if (session) args.push('--session', session)
  try {
    const out = execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, facts: JSON.parse(out) }
  } catch (e) {
    let facts = null
    try { facts = JSON.parse(String(e.stdout || '')) } catch { /* not JSON */ }
    return { ok: false, error: 'guard-facts failed', code: e.status ?? 1, facts }
  }
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/spiral-guards: нет ctx.connection.fetch — маршрут не зарегистрирован')
    return
  }
  const route = {
    path: `${ROUTES}/facts`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      let url
      try { url = new URL(request.url, 'http://localhost') } catch { return json({ ok: false, error: 'bad-url' }, 400) }
      const card = url.searchParams.get('card') || ''
      const session = url.searchParams.get('session') || ''
      if (card && !/^docs\/sessions\/[A-Za-z0-9._-]+\.md$/.test(card)) return json({ ok: false, error: 'bad-card' }, 400)
      if (session && !/^[A-Za-z0-9_-]+$/.test(session)) return json({ ok: false, error: 'bad-session' }, 400)
      const result = guardFacts({ root, card, session })
      return json({ version: VERSION, ...result })
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(route), '@stratum/spiral-guards: факты')
  ctx.logger?.info?.(`@stratum/spiral-guards: маршрут ${ROUTES}/facts`)
}
