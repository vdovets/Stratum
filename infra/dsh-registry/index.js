/**
 * @file index.js
 * @role Host-половина бандла «Реестр»: серверный прокси к мосту tgbridge.
 *       Браузер ходит на свой `/api/stratum-registry/state`, плагин запрашивает
 *       `/registry.json` у моста и возвращает ответ. Токен не нужен: эндпоинт
 *       читает снимок и ничего не пишет.
 * @exports name, inject, apply
 * @uses config (endpoint), fetch
 * @invariants Только чтение; маршрут точный `/api/…` на `ctx.connection.fetch`,
 *             поэтому его видят только аутентифицированные владельцы DSH.
 */
export const name = 'stratum-registry'
export const inject = ['connection']

const ROUTES = '/api/stratum-registry'
const VERSION = '0.1.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function upstream(endpoint, path) {
  const res = await fetch(`${endpoint}${path}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  })
  const text = await res.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = { ok: false, error: 'bad-upstream', message: 'мост ответил не JSON' }
  }
  return { status: res.status, payload }
}

export function apply(ctx, config = {}) {
  const endpoint = String(config.endpoint || 'http://tgbridge:8098').replace(/\/+$/, '')
  const log = ctx.logger

  /** GET /api/stratum-registry/state — тот же снимок, что у /registry в боте. */
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const { status, payload } = await upstream(endpoint, '/registry.json')
        if (status !== 200 || !payload || payload.ok !== true) {
          return json({ ok: false, error: 'upstream', status, upstream: String((payload && payload.error) || ''), message: 'мост не отдал снимок реестра' }, 502)
        }
        return json({ ...payload, proxy: { version: VERSION } })
      } catch (error) {
        return json({ ok: false, error: 'upstream-down', message: 'мост недоступен' }, 502)
      }
    },
  }

  if (typeof ctx.connection?.fetch?.register !== 'function') {
    log?.warn?.('@stratum/registry: в этой сборке DSH нет ctx.connection.fetch — маршрут не зарегистрирован')
    return
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/registry: чтение')

  log?.info?.(`@stratum/registry: маршрут ${ROUTES}/state`)
}
