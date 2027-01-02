/**
 * Host half of «Публичная ссылка на сессию»: same-origin routes behind the DSH
 * browser session that manage public read-only session snapshots.
 *
 * Routes (all require the owner's DSH web cookie, same as the rest of /api):
 *   POST /api/stratum-public-link/create  {sessionId, ttlHours?, title?} -> link
 *   GET  /api/stratum-public-link/list?sessionId=...                    -> items
 *   POST /api/stratum-public-link/revoke  {token}                       -> revoked
 *
 * The snapshot itself is produced by scripts/liveshare-public-snapshot.mjs
 * (already merged; capability URL served by the relay). Secrets are masked by
 * the generator; this plugin only passes a validated session id and prints no
 * secrets.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  ROUTES,
  publicBase,
  validSessionId,
  validToken,
  normalizeTtl,
  snapshotArgs,
  linkOf,
  publicItem,
} from './core.mjs'

export const name = 'stratum-public-session-link'
export const inject = ['connection']
const VERSION = '0.1.0'
const run = promisify(execFile)

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function errorText(error) {
  const detail = String(error?.stderr || error?.message || error || '').trim()
  return detail.split('\n').slice(-2).join(' ').slice(0, 300)
}

export function apply(ctx, config = {}) {
  const root = String(config.root || '/workspace')
  const script = String(config.script || join(root, 'scripts', 'liveshare-public-snapshot.mjs'))
  const publicDir = String(
    config.publicDir || process.env.LIVESHARE_PUBLIC_DIR || join(root, 'var', 'liveshare-relay', 'data', 'public'),
  )
  const base = publicBase(config)
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/public-session-link: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }

  const createRoute = {
    path: `${ROUTES}/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400)
      }
      const sessionId = String(body?.sessionId || '')
      if (!validSessionId(sessionId)) {
        return json({ ok: false, error: 'bad-session', message: 'нужен корректный id сессии' }, 400)
      }
      const ttlHours = normalizeTtl(body?.ttlHours)
      const title = typeof body?.title === 'string' ? body.title : ''
      try {
        const { stdout } = await run(process.execPath, [script, ...snapshotArgs({ sessionId, ttlHours, title })], {
          cwd: root,
          env: { ...process.env, LIVESHARE_PUBLIC_DIR: publicDir, LIVESHARE_PUBLIC_BASE: base },
          timeout: 60000,
          maxBuffer: 4 * 1024 * 1024,
        })
        const line = String(stdout).trim().split('\n').pop()
        const out = JSON.parse(line)
        if (!out || !validToken(out.token)) throw new Error('генератор не вернул токен')
        return json({
          ok: true,
          sessionId: out.sessionId || sessionId,
          title: out.title || '',
          messages: Number(out.messages) || 0,
          token: out.token,
          link: out.html || linkOf(base, out.token),
          txtLink: out.txt || linkOf(base, out.token, true),
          expires: out.expires || '',
          expiresAt: Number(out.expiresAt) || 0,
          ttlHours,
          version: VERSION,
        })
      } catch (error) {
        return json({ ok: false, error: 'snapshot-failed', message: errorText(error) }, 500)
      }
    },
  }

  const listRoute = {
    path: `${ROUTES}/list`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      let sessionId = ''
      try {
        sessionId = new URL(request.url, 'http://local').searchParams.get('sessionId') || ''
      } catch {
        sessionId = ''
      }
      if (!validSessionId(sessionId)) {
        return json({ ok: false, error: 'bad-session', message: 'нужен корректный id сессии' }, 400)
      }
      const now = Date.now()
      const items = []
      if (existsSync(publicDir)) {
        for (const file of readdirSync(publicDir).filter((f) => f.endsWith('.json'))) {
          try {
            const meta = JSON.parse(readFileSync(join(publicDir, file), 'utf8'))
            if (meta?.sessionId === sessionId && validToken(meta.token)) items.push(publicItem(meta, base, now))
          } catch { /* повреждённый файл пропускаем */ }
        }
      }
      items.sort((a, b) => b.expiresAt - a.expiresAt)
      return json({ ok: true, sessionId, items, version: VERSION })
    },
  }

  const revokeRoute = {
    path: `${ROUTES}/revoke`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return json({ ok: false, error: 'bad-json', message: 'тело не JSON' }, 400)
      }
      const token = String(body?.token || '')
      if (!validToken(token)) {
        return json({ ok: false, error: 'bad-token', message: 'некорректный токен' }, 400)
      }
      let removed = false
      for (const ext of ['html', 'txt', 'json']) {
        try {
          unlinkSync(join(publicDir, `${token}.${ext}`))
          removed = true
        } catch { /* уже удалён/истёк */ }
      }
      return json({ ok: true, revoked: removed, token, version: VERSION })
    },
  }

  ctx.effect?.(() => ctx.connection.fetch.register(createRoute), '@stratum/public-session-link: создание')
  ctx.effect?.(() => ctx.connection.fetch.register(listRoute), '@stratum/public-session-link: список')
  ctx.effect?.(() => ctx.connection.fetch.register(revokeRoute), '@stratum/public-session-link: отзыв')
  ctx.logger?.info?.(`@stratum/public-session-link: маршруты ${ROUTES}/create, /list, /revoke`)
}
