/**
 * @file index.js
 * @role Host half of `@stratum/push`: serves the service worker, the VAPID public
 *   key and the subscription endpoints, watches the events that need a human, and
 *   sends Web Push to every subscribed device.
 * @exports name, inject, apply, VERSION, PUSH_TOKEN_HEADER, PUSH_TOKEN_META
 * @uses ./webpush.js, ./store.js, ./messages.js, ctx.webServer, ctx.credentials,
 *   ctx.jobs (optional), ctx.sessionTitle (optional)
 * @invariants
 * - The plugin never answers an approval or a question: it only reports one.
 *   `next()` keeps the decision with the interface that owns it.
 * - Exact routes of a plugin are PUBLIC (no DSH cookie gate), so everything but
 *   `/sw.js` and `/push/vapid` requires the per-process token injected into the
 *   authenticated index.html.
 * - A notification failure never breaks a turn: every delivery path ends in a
 *   caught promise and a counter, never in a rejected event.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import * as messages from './messages.js'
import {
  addSubscription,
  ensureVapidKeys,
  listSubscriptions,
  markDelivered,
  normalizeSubscription,
  removeSubscription,
} from './store.js'
import { sendNotification } from './webpush.js'

export const name = 'stratum-push'
export const inject = ['webServer', 'credentials']

/** Версия бандла: попадает в ответ `/push/status`, чтобы проверка не гадала. */
export const VERSION = '0.1.1'
/** Заголовок, которым клиент подтверждает, что он — вошедшая страница. */
export const PUSH_TOKEN_HEADER = 'x-stratum-push'
/** Имя мета-тега с одноразовым токеном в index.html. */
export const PUSH_TOKEN_META = 'stratum-push'

const DEFAULT_THROTTLE_MS = 20_000
const DEFAULT_QUIET_MS = 60_000
const DEFAULT_TTL_SECONDS = 3_600
const MAX_BODY_BYTES = 16_384
const MAX_PREVIEWS = 200
const MAX_BODY_CHARS = 1_200

/**
 * Текст последнего ответа агента — превью для уведомления.
 * @param {{ content?: unknown }} message AssistantMessage
 * @returns {string}
 */
function assistantText(message) {
  const blocks = Array.isArray(message?.content) ? message.content : []
  return blocks
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
    .slice(0, MAX_BODY_CHARS)
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/**
 * Прочитать JSON-тело с пределом размера.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [limit]
 * @returns {Promise<unknown>}
 */
function readJsonBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('invalid json'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Постоянное по времени сравнение токена: длина проверяется до сравнения, иначе
 * `timingSafeEqual` бросает и подсказывает длину.
 * @param {unknown} provided
 * @param {string} expected
 * @returns {boolean}
 */
function tokenMatches(provided, expected) {
  if (typeof provided !== 'string' || provided.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
}

/**
 * Заменить или вставить мета-тег токена в index.html. Страница за auth-гейтом
 * DSH, поэтому токен получает только вошедший браузер.
 * @param {string} html
 * @param {string} token
 * @returns {string}
 */
export function stampToken(html, token) {
  const tag = `<meta name="${PUSH_TOKEN_META}" content="${token}" />`
  const existing = new RegExp(`<meta\\s+name="${PUSH_TOKEN_META}"[^>]*>`)
  if (existing.test(html)) return html.replace(existing, tag)
  return html.replace(/<head[^>]*>/i, (open) => `${open}\n    ${tag}`)
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{
 *   events?: Partial<typeof messages.DEFAULT_RULES>,
 *   throttleMs?: number,
 *   quietMs?: number,
 *   ttlSeconds?: number,
 *   vapidSubject?: string,
 *   fetchImpl?: typeof fetch,
 * }} [config]
 */
export function apply(ctx, config = {}) {
  const rules = { ...messages.DEFAULT_RULES, ...(config.events ?? {}) }
  const subject = config.vapidSubject ?? 'mailto:stratum@stratum.is'
  const ttlSeconds = config.ttlSeconds ?? DEFAULT_TTL_SECONDS
  const throttle = messages.createThrottle({ windowMs: config.throttleMs ?? DEFAULT_THROTTLE_MS })
  const presence = messages.createPresence({ quietMs: config.quietMs ?? DEFAULT_QUIET_MS })
  // Мост должен знать, что человек смотрит вкладку: иначе он не может молчать
  // (ТЗ §5.8). Отметка — один короткий POST; недоступный мост не ломает канал.
  const visibilityUrl = config.bridgeVisibilityUrl ?? 'http://tgbridge:8098/visibility'
  const forwardVisibility = async (visible) => {
    try {
      await (config.fetchImpl ?? fetch)(visibilityUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ visible }),
        signal: AbortSignal.timeout(2000),
      })
    } catch {
      // Мост лежит или ещё не поднялся — push продолжает работать, это не ошибка.
    }
  };

  const token = randomBytes(32).toString('base64url')
  const swBytes = readFileSync(path.join(import.meta.dirname, 'sw.js'))
  /** @type {Map<string, string>} sessionId → превью последнего ответа */
  const previews = new Map()
  /** @type {Map<string, object>} sessionId → живой объект сессии */
  const liveSessions = new Map()
  /** @type {Map<string, string>} `${sessionId}:${callId}` → имя инструмента */
  const toolNames = new Map()
  const stats = { sent: 0, failed: 0, dropped: 0, skipped: 0, lastSentAt: null, lastError: null }
  let vapidPromise

  const vapid = () => {
    vapidPromise ??= ensureVapidKeys(ctx.credentials)
    return vapidPromise
  }
  const ignore = (error) => {
    stats.lastError = error instanceof Error ? error.message : String(error)
  }

  /**
   * Описание сессии для текста уведомления.
   * @param {object|undefined} session
   * @returns {{ label: string, sessionId: string|undefined, preview: string|undefined }}
   */
  function where(session) {
    const header = session?.header ?? {}
    const sessionId = session?.id ?? header.id
    let title
    try {
      title = session === undefined ? undefined : ctx.get('sessionTitle')?.get(session)?.title ?? undefined
    } catch {
      title = undefined
    }
    return {
      label: messages.sessionLabel({ title, cwd: header.cwd, id: sessionId }),
      sessionId,
      preview: sessionId === undefined ? undefined : previews.get(sessionId),
    }
  }

  /**
   * Доставить уведомление на все подписки. `force` обходит тишину и склейку —
   * это нужно только кнопке «Проверить».
   * @param {object|null} message
   * @param {{ force?: boolean }} [options]
   * @returns {Promise<{ delivered: number, failed: number, gone: number }|null>}
   */
  async function deliver(message, options = {}) {
    if (message === null || message === undefined) return null
    if (!options.force && presence.quiet()) {
      stats.skipped += 1
      return null
    }
    const key = message.sessionId ?? 'global'
    if (!options.force && !throttle.allow(key)) {
      stats.dropped += 1
      return null
    }
    const subscriptions = await listSubscriptions(ctx.credentials)
    if (subscriptions.length === 0) return { delivered: 0, failed: 0, gone: 0 }
    let keys
    try {
      keys = await vapid()
    } catch (error) {
      ignore(error)
      return { delivered: 0, failed: subscriptions.length, gone: 0 }
    }
    const payload = {
      ...message,
      urgency: message.urgency ?? 'normal',
      url: message.sessionId ? `/?session=${encodeURIComponent(message.sessionId)}` : '/',
    }
    const results = []
    for (const subscription of subscriptions) {
      const result = await sendNotification(subscription, payload, {
        privateKeyPem: keys.privateKeyPem,
        publicKey: keys.publicKey,
        subject,
        ttlSeconds,
        fetchImpl: config.fetchImpl,
      })
      results.push(result)
      if (result.error !== undefined) stats.lastError = result.error
      await markDelivered(ctx.credentials, subscription.endpoint, { ok: result.ok, gone: result.gone })
    }
    const delivered = results.filter((result) => result.ok).length
    const gone = results.filter((result) => result.gone).length
    stats.sent += delivered
    stats.failed += results.length - delivered
    if (delivered > 0) stats.lastSentAt = Date.now()
    return { delivered, failed: results.length - delivered, gone }
  }

  /** Отправка из событий: ошибка остаётся счётчиком, а не падением хода. */
  function notify(message) {
    void deliver(message).catch(ignore)
  }

  // ── Маршруты ────────────────────────────────────────────────────────────────

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/sw.js',
    resource: async (request) => new Response(request.method === 'HEAD' ? null : swBytes, {
      status: 200,
      headers: {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'no-cache',
        'service-worker-allowed': '/',
      },
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/vapid',
    resource: async () => {
      try {
        const keys = await vapid()
        return Response.json({ key: keys.publicKey })
      } catch (error) {
        ignore(error)
        return Response.json({ error: 'vapid unavailable' }, { status: 503 })
      }
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/subscribe',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      if (!tokenMatches(req.headers[PUSH_TOKEN_HEADER], token)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      let body
      try {
        body = await readJsonBody(req)
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : 'bad body' })
        return
      }
      const subscription = normalizeSubscription(body?.subscription, { userAgent: req.headers['user-agent'] })
      if (subscription === null) {
        sendJson(res, 400, { error: 'bad subscription' })
        return
      }
      const result = await addSubscription(ctx.credentials, subscription)
      sendJson(res, 200, { ok: true, ...result })
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/unsubscribe',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      if (!tokenMatches(req.headers[PUSH_TOKEN_HEADER], token)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      let body
      try {
        body = await readJsonBody(req)
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : 'bad body' })
        return
      }
      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : ''
      if (endpoint === '') {
        sendJson(res, 400, { error: 'endpoint required' })
        return
      }
      sendJson(res, 200, { ok: true, ...(await removeSubscription(ctx.credentials, endpoint)) })
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/hello',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      if (!tokenMatches(req.headers[PUSH_TOKEN_HEADER], token)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      let body
      try {
        body = await readJsonBody(req)
      } catch {
        body = undefined
      }
      if (body?.visible === false) presence.hidden()
      else presence.seen()
      void forwardVisibility(body?.visible !== false)
      sendJson(res, 200, { ok: true })
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/status',
    // Личные данные (адреса устройств) — значит handler, а не публичный resource.
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      if (!tokenMatches(req.headers[PUSH_TOKEN_HEADER], token)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      const subscriptions = await listSubscriptions(ctx.credentials)
      sendJson(res, 200, {
        version: VERSION,
        devices: subscriptions.map((subscription) => ({
          ua: subscription.ua,
          createdAt: subscription.createdAt,
          lastSentAt: subscription.lastSentAt ?? null,
          failures: subscription.failures ?? 0,
        })),
        rules,
        quiet: presence.quiet(),
        stats,
      })
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/push/test',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      if (!tokenMatches(req.headers[PUSH_TOKEN_HEADER], token)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      const result = await deliver(messages.buildTest(), { force: true })
      sendJson(res, 200, { ok: (result?.delivered ?? 0) > 0, ...(result ?? {}) })
    },
  }))

  ctx.effect(() => ctx.webServer.tapIndex((html) => stampToken(html, token)))

  // ── События ─────────────────────────────────────────────────────────────────

  ctx.on('session/created', (session) => {
    const id = session?.id
    if (typeof id !== 'string') return
    liveSessions.set(id, session)
    if (liveSessions.size > MAX_PREVIEWS) liveSessions.delete(liveSessions.keys().next().value)
  })

  ctx.on('session/event', (session, event) => {
    const header = session?.header ?? {}
    if (messages.isSubagent(header)) return
    const id = session?.id ?? header.id
    if (typeof id === 'string' && !liveSessions.has(id)) {
      liveSessions.set(id, session)
      if (liveSessions.size > MAX_PREVIEWS) liveSessions.delete(liveSessions.keys().next().value)
    }
    if (event?.type === 'assistant/message') {
      const text = assistantText(event.data?.message)
      if (id !== undefined && text !== '') {
        previews.set(id, text)
        if (previews.size > MAX_PREVIEWS) previews.delete(previews.keys().next().value)
      }
      return
    }
    if (event?.type === 'tool/call' && typeof event.data?.callId === 'string') {
      if (id !== undefined) {
        toolNames.set(`${id}:${event.data.callId}`, event.data.name ?? 'инструмент')
        if (toolNames.size > MAX_PREVIEWS) toolNames.delete(toolNames.keys().next().value)
      }
      return
    }
    if (event?.type === 'turn/end') {
      if (!rules.turnEnd) return
      const reason = event.data?.reason
      notify(messages.buildTurnEnd(reason, where(session)))
      return
    }
    if (event?.type === 'tool/result' && rules.toolError) {
      const data = event.data ?? {}
      const failed = data.error !== undefined || data.message?.isError === true
      if (!failed) return
      notify(messages.buildToolError({
        name: typeof data.callId === 'string' && id !== undefined ? toolNames.get(`${id}:${data.callId}`) : undefined,
        code: data.error?.code,
        reason: data.error?.reason,
      }, where(session)))
    }
  })

  const jobs = ctx.get('jobs')
  if (jobs?.events?.subscribe !== undefined) {
    ctx.effect(() => jobs.events.subscribe({ owners: 'all' }, (event) => {
      if (event?.type !== 'settled' || event.awaited === true || !rules.jobSettled) return
      const session = event.job?.owner === undefined ? undefined : liveSessions.get(event.job.owner)
      notify(messages.buildJobSettled(event.job, where(session)))
    }))
  }

  ctx.on('approval/request', (request, next) => {
    const pending = next()
    if (rules.approval) notify(messages.buildApproval(request, where(request?.agent?.session)))
    return pending
  })

  ctx.on('user-questions/request', (request, next) => {
    const pending = next()
    if (rules.question) notify(messages.buildQuestion(request, where(request?.agent?.session)))
    return pending
  })

  // Пару готовим заранее: первый вопрос владельцу не должен ждать генерацию.
  void vapid().catch(ignore)
}
