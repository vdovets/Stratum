/**
 * @file index.js
 * @role Host-половина бандла «Теги»: серверный прокси к мосту tgbridge. Браузер
 *       ходит на свои `/api/stratum-tags/*`, плагин добавляет Bearer-токен и
 *       возвращает ответ — токен в страницу не попадает никогда.
 * @exports name, inject, apply
 * @uses config (endpoint, tokenFile), fetch, node:fs
 * @invariants Токен читается только на сервере и не логируется; без токена чтение
 *             идёт через открытый `/tags/export` (read-only), а запись выключена;
 *             маршруты — точные `/api/…` на `ctx.connection.fetch`, поэтому их
 *             видят только аутентифицированные владельцы (DSH-куки), не сеть.
 */
import fs from 'node:fs'

export const name = 'stratum-tags'
// Без `connection` нет маршрутов `/api` — плагин не должен монтироваться наполовину.
export const inject = ['connection']

const ROUTES = '/api/stratum-tags'
const VERSION = '0.1.0'

/** Прочитать токен: env (для тестов) или файл секрета. Значение не логируется. */
function readToken(config) {
  const fromEnv = String(config.token || '')
  if (fromEnv) return fromEnv
  const file = String(config.tokenFile || '/run/secrets/tags-token')
  try {
    return fs.readFileSync(file, 'utf8').trim()
  } catch {
    return ''
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Прокси: один запрос к мосту.
 * Пустой `token` — запрос без Authorization: так читается открытый `/tags/export`,
 * когда файла секрета нет (окно остаётся работоспособным, но только на чтение).
 */
async function upstream(endpoint, path, token, { method = 'GET', body } = {}) {
  const headers = { accept: 'application/json' }
  if (token !== '') headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(`${endpoint}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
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
  const allowWrite = config.allowWrite !== false
  const token = readToken(config)
  const readOnly = token === '' || !allowWrite
  const log = ctx.logger

  if (token === '') {
    log?.warn?.('@stratum/tags: токен тегов не найден — окно работает только на чтение')
  }

  /** GET /api/stratum-tags/state — снимок для панели (тот же /tags/export). */
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        // Без токена — открытый экспорт моста: панель показывает данные read-only.
        const { status, payload } = await upstream(endpoint, '/tags/export', readOnly ? '' : token)
        if (status !== 200 || !payload || payload.ok !== true) {
          return json({ ok: false, error: 'upstream', status, message: 'мост тегов не ответил' }, 502)
        }
        return json({ ...payload, proxy: { version: VERSION, readOnly } })
      } catch (error) {
        return json({ ok: false, error: 'upstream-down', message: String(error?.message || error) }, 502)
      }
    },
  }

  /** POST /api/stratum-tags/tag — ручной тег через мост (запись только с токеном). */
  const writeRoute = {
    path: `${ROUTES}/tag`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      if (readOnly) {
        return json({ ok: false, error: 'read-only', message: 'Запись выключена: на сервере нет токена тегов.' }, 503)
      }
      let body
      try {
        body = await request.json()
      } catch {
        return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400)
      }
      const action = String(body?.action || '').toLowerCase()
      const tag = String(body?.tag || '')
      const chatId = Number(body?.chatId)
      const threadId = Number(body?.threadId)
      if ((action !== 'add' && action !== 'remove') || tag === '' || !Number.isInteger(chatId) || !Number.isInteger(threadId) || threadId < 0) {
        return json({ ok: false, error: 'bad-target', message: 'нужны action (add|remove), tag, chatId и threadId' }, 400)
      }
      try {
        const { status, payload } = await upstream(endpoint, '/tags', token, {
          method: 'POST',
          body: { action, tag, chatId, threadId },
        })
        return json(payload, status)
      } catch (error) {
        return json({ ok: false, error: 'upstream-down', message: String(error?.message || error) }, 502)
      }
    },
  }

  // Публичный API DSH: ctx.connection.fetch.register(route) — точный маршрут под /api.
  // Старая сборка DSH могла не иметь этого реестра: тогда плагин молчит, а не падает.
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    log?.warn?.('@stratum/tags: в этой сборке DSH нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/tags: чтение')
  ctx.effect?.(() => ctx.connection.fetch.register(writeRoute), '@stratum/tags: запись')

  log?.info?.(`@stratum/tags: маршруты ${ROUTES}/state и ${ROUTES}/tag (${readOnly ? 'только чтение' : 'чтение и запись'})`)
}
