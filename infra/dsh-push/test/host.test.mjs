/**
 * @file host.test.mjs
 * @role Host-часть целиком, но без сети и без DSH: поддельный `ctx` с
 *   `webServer`/`credentials`, поддельные `req`/`res`, подменённый `fetch`.
 *   Проверяется то, что иначе проверяется на живом сервере с телефоном в руке:
 *   токен в index.html, 403 без токена, подписка, статус, тестовое уведомление,
 *   тишина при видимой вкладке, уведомление о конце хода и НЕуведомление о «стоп».
 * @exports —
 * @uses node:test, node:assert/strict, node:events, ../index.js
 * @invariants
 * - Решение по подтверждению возвращается ровно тем, что отдал `next()`:
 *   плагин только сообщает, никогда не отвечает за человека.
 */

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import { apply, stampToken, PUSH_TOKEN_HEADER } from '../index.js'

const UA_PUBLIC = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'
const AUTH_SECRET = 'BTBZMqHH6r4Tts7J_aSIgg'

/** Подписка, которую браузер прислал бы (ключи — из вектора RFC 8291). */
const SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/wp/test-endpoint',
  keys: { p256dh: UA_PUBLIC, auth: AUTH_SECRET },
}

/**
 * Хранилище credential-записей в памяти: `modifyRecord` не пишет, если mutate
 * вернул `undefined` — так же, как настоящий провайдер.
 */
function fakeCredentials() {
  const records = new Map()
  return {
    records,
    async readRecord(key) {
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(key))
      if (next !== undefined) records.set(key, next)
      return records.get(key)
    },
  }
}

/** Минимальный `IncomingMessage`: заголовки, метод, тело событиями. */
function fakeRequest(method, headers = {}, body) {
  const request = new EventEmitter()
  request.method = method
  request.headers = headers
  setImmediate(() => {
    if (body !== undefined) request.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
    request.emit('end')
  })
  return request
}

/** Минимальный `ServerResponse`: код, заголовки и склеенное тело. */
function fakeResponse() {
  return {
    status: 0,
    headers: {},
    text: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers ?? {}
    },
    end(chunk) {
      if (chunk !== undefined) this.text += String(chunk)
    },
  }
}

/**
 * Собрать плагин с поддельным контекстом.
 * @param {{ fetchImpl?: Function }} [options]
 */
function boot(options = {}) {
  const routes = new Map()
  const taps = []
  const listeners = new Map()
  const credentials = fakeCredentials()
  const calls = []
  // Отметки видимости для моста — отдельный список: остальные тесты считают
  // только обращения к push-сервису.
  const visibilityCalls = []
  const fetchImpl = options.fetchImpl ?? (async (url, init) => {
    if (String(url).includes('/visibility')) {
      visibilityCalls.push({ url, init })
      return new Response(null, { status: 200 })
    }
    calls.push({ url, init })
    return new Response(null, { status: 201 })
  })
  const ctx = {
    effect: (fn) => {
      fn()
      return () => {}
    },
    on: (type, listener) => {
      listeners.set(type, listener)
      return () => {}
    },
    get: () => undefined,
    credentials,
    webServer: {
      register: (route) => {
        routes.set(route.path, route)
        return () => {}
      },
      tapIndex: (fn) => {
        taps.push(fn)
        return () => {}
      },
    },
  }
  apply(ctx, { fetchImpl })
  const token = /content="([^"]+)"/.exec(taps[0]('<html><head></head></html>'))?.[1]
  assert.ok(token, 'токен не попал в index.html')
  return { routes, listeners, credentials, calls, visibilityCalls, token }
}

test('мета-тег токена вставляется и заменяется, а не дублируется', () => {
  const first = stampToken('<html><head><title>x</title></head></html>', 'aaa')
  assert.match(first, /<meta name="stratum-push" content="aaa" \/>/)
  const second = stampToken(first, 'bbb')
  assert.match(second, /content="bbb"/)
  assert.equal(second.match(/stratum-push/g).length, 1)
  assert.match(second, /<title>x<\/title>/)
})

test('видимость вкладки пересылается мосту: {visible} на /push/hello', async () => {
  const { routes, visibilityCalls, token } = boot()
  const headers = { [PUSH_TOKEN_HEADER]: token }
  await routes.get('/push/hello').handler(fakeRequest('POST', headers, { visible: true }), fakeResponse())
  const seenBeat = visibilityCalls[0]
  assert.ok(seenBeat, 'мост должен получить отметку видимости')
  assert.equal(seenBeat.init.method, 'POST')
  assert.deepEqual(JSON.parse(seenBeat.init.body), { visible: true })

  await routes.get('/push/hello').handler(fakeRequest('POST', headers, { visible: false }), fakeResponse())
  const hiddenBeat = visibilityCalls[visibilityCalls.length - 1]
  assert.deepEqual(JSON.parse(hiddenBeat.init.body), { visible: false })
})

test('плагин занимает ровно свои точные маршруты и /sw.js', () => {
  const { routes } = boot()
  assert.deepEqual([...routes.keys()].sort(), [
    '/push/hello', '/push/status', '/push/subscribe', '/push/test', '/push/unsubscribe', '/push/vapid', '/sw.js',
  ])
  for (const route of routes.values()) assert.equal(route.kind, 'exact')
  assert.ok(routes.get('/sw.js').resource, '/sw.js отдаётся ресурсом (GET/HEAD)')
  assert.ok(routes.get('/push/status').handler, 'статус — handler: там личные данные')
})

test('service worker отдаётся как JavaScript и разрешён в корень', async () => {
  const { routes } = boot()
  const response = await routes.get('/sw.js').resource(new Request('https://agents.offlinenet.io/sw.js'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/javascript; charset=utf-8')
  assert.equal(response.headers.get('service-worker-allowed'), '/')
  const source = await response.text()
  assert.match(source, /addEventListener\('push'/)
  assert.match(source, /notificationclick/)
})

test('без токена подписка и статус отвечают 403: точные маршруты публичны', async () => {
  const { routes } = boot()
  for (const path of ['/push/subscribe', '/push/unsubscribe', '/push/hello', '/push/test']) {
    const response = fakeResponse()
    await routes.get(path).handler(fakeRequest('POST', {}, {}), response)
    assert.equal(response.status, 403, path)
  }
  const status = fakeResponse()
  await routes.get('/push/status').handler(fakeRequest('GET', {}), status)
  assert.equal(status.status, 403)
})

test('подписка: валидные ключи сохраняются, мусор отвергается', async () => {
  const { routes, credentials, token } = boot()
  const headers = { [PUSH_TOKEN_HEADER]: token, 'user-agent': 'iPhone Safari' }

  const bad = fakeResponse()
  await routes.get('/push/subscribe').handler(
    fakeRequest('POST', headers, { subscription: { endpoint: 'https://x.example/p', keys: { p256dh: 'AA', auth: AUTH_SECRET } } }),
    bad,
  )
  assert.equal(bad.status, 400)

  const local = fakeResponse()
  await routes.get('/push/subscribe').handler(
    fakeRequest('POST', headers, { subscription: { endpoint: 'http://localhost/p', keys: SUBSCRIPTION.keys } }),
    local,
  )
  assert.equal(local.status, 400, 'http-адрес не должен приниматься')

  const good = fakeResponse()
  await routes.get('/push/subscribe').handler(fakeRequest('POST', headers, { subscription: SUBSCRIPTION }), good)
  assert.equal(good.status, 200)
  assert.deepEqual(JSON.parse(good.text), { ok: true, count: 1, added: true })

  const stored = await credentials.readRecord('stratum-push/subscriptions')
  assert.equal(stored.payload.list[0].endpoint, SUBSCRIPTION.endpoint)
  assert.equal(stored.payload.list[0].ua, 'iPhone Safari')
})

test('статус показывает подписанные устройства и правила', async () => {
  const { routes, token } = boot()
  const headers = { [PUSH_TOKEN_HEADER]: token }
  await routes.get('/push/subscribe').handler(fakeRequest('POST', headers, { subscription: SUBSCRIPTION }), fakeResponse())

  const status = fakeResponse()
  await routes.get('/push/status').handler(fakeRequest('GET', headers), status)
  assert.equal(status.status, 200)
  const body = JSON.parse(status.text)
  assert.equal(body.version, '0.1.1')
  assert.equal(body.devices.length, 1)
  assert.equal(body.rules.toolError, false)
  assert.equal(body.quiet, false)
})

test('тестовое уведомление уходит на устройство зашифрованным телом', async () => {
  const { routes, token, calls } = boot()
  const headers = { [PUSH_TOKEN_HEADER]: token }
  await routes.get('/push/subscribe').handler(fakeRequest('POST', headers, { subscription: SUBSCRIPTION }), fakeResponse())

  const response = fakeResponse()
  await routes.get('/push/test').handler(fakeRequest('POST', headers), response)
  assert.equal(response.status, 200)
  assert.equal(JSON.parse(response.text).delivered, 1)

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, SUBSCRIPTION.endpoint)
  assert.equal(calls[0].init.headers['content-encoding'], 'aes128gcm')
  assert.match(calls[0].init.headers.authorization, /^vapid t=/)
  assert.ok(calls[0].init.body.length > 86, 'тело = заголовок 86 байт + шифротекст')
})

test('конец хода уведомляет, «стоп» и субагент — нет', async () => {
  const { listeners, routes, token, calls } = boot()
  const headers = { [PUSH_TOKEN_HEADER]: token }
  await routes.get('/push/subscribe').handler(fakeRequest('POST', headers, { subscription: SUBSCRIPTION }), fakeResponse())

  const listener = listeners.get('session/event')
  assert.ok(listener, 'плагин слушает session/event')

  const session = { id: 's-1', header: { id: 's-1', cwd: '/workspace' } }
  listener(session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Готово: PR открыт.' }] } } })

  // «стоп» владельца и субагентская сессия тишины: будить нечем.
  listener(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted' } } })
  listener({ id: 's-2', header: { id: 's-2', origin: 'subagent' } }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(calls.length, 0, 'ни aborted, ни субагент не будят')

  listener(session, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(calls.length, 1, 'завершённый ход будит один раз')
  assert.match(calls[0].init.headers.authorization, /^vapid t=/)

  // Теперь вкладка видима: тот же конец хода в другой сессии молчит.
  await routes.get('/push/hello').handler(fakeRequest('POST', headers, { visible: true }), fakeResponse())
  const status = fakeResponse()
  await routes.get('/push/status').handler(fakeRequest('GET', headers), status)
  assert.equal(JSON.parse(status.text).quiet, true)

  listener({ id: 's-9', header: { id: 's-9', cwd: '/workspace' } }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(calls.length, 1, 'видимая вкладка — телефон молчит')
})

test('подтверждение возвращает решение интерфейса, а не своё', async () => {
  const { listeners } = boot()
  const handler = listeners.get('approval/request')
  assert.ok(handler, 'плагин слушает approval/request')
  const request = { toolName: 'bash', reason: 'удаление файлов', agent: { session: { id: 's-3', header: { id: 's-3', cwd: '/workspace' } } } }
  const decided = Promise.resolve('allowed-once')
  const outcome = await handler(request, () => decided)
  assert.equal(outcome, 'allowed-once')
})

test('вопрос агента тоже только сообщается', async () => {
  const { listeners } = boot()
  const handler = listeners.get('user-questions/request')
  assert.ok(handler)
  const answer = { answers: [{ id: 'q1', selected: ['да'] }] }
  const outcome = await handler({ questions: [{ id: 'q1', question: 'Выкатывать?' }] }, async () => answer)
  assert.deepEqual(outcome, answer)
})
