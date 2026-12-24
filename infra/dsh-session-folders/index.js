/**
 * Host-половина плагина виртуальных папок сессий.
 *
 * Маршруты под `/api/stratum-folders/*` регистрируются через публичный
 * `ctx.connection.fetch.register` — их видят только аутентифицированные
 * владельцы DSH, не внешняя сеть. Хранилище — один JSON-файл в DSH_HOME.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { applyAction, loadState, saveState, STORE_VERSION } from './store.js'

export const name = 'stratum-session-folders'
export const inject = ['connection']

const ROUTES = '/api/stratum-folders'
export const VERSION = '0.1.2'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const dshHome = String(config.dshHome || process.env.DSH_HOME || join(homedir(), '.dsh'))
  const file = join(dshHome, 'storages', 'session-folders.json')
  const log = ctx.logger

  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const state = loadState(file)
        return json({ ok: true, ...state, version: VERSION, storeVersion: STORE_VERSION })
      } catch (error) {
        return json({ ok: false, error: `не удалось прочитать папки: ${String(error?.message || error)}` }, 500)
      }
    },
  }

  const actionRoute = {
    path: `${ROUTES}/action`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return json({ ok: false, error: 'тело запроса не JSON' }, 400)
      }
      try {
        const current = loadState(file)
        const result = applyAction(current, body)
        if (!result.ok) return json(result, 400)
        saveState(file, result.state)
        return json({ ok: true, ...result.state, version: VERSION, storeVersion: STORE_VERSION, ...(result.folder === undefined ? {} : { folder: result.folder }) })
      } catch (error) {
        return json({ ok: false, error: `не удалось сохранить папки: ${String(error?.message || error)}` }, 500)
      }
    },
  }

  if (typeof ctx.connection?.fetch?.register !== 'function') {
    log?.warn?.('@stratum/session-folders: в этой сборке DSH нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/session-folders: чтение')
  ctx.effect?.(() => ctx.connection.fetch.register(actionRoute), '@stratum/session-folders: запись')
  log?.info?.(`@stratum/session-folders: маршруты ${ROUTES}/state и ${ROUTES}/action, файл ${file}`)
}
