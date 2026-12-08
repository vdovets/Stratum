/**
 * @file test/proxy.test.mjs
 * @role Хост-половина «Тегов»: точные маршруты `/api/stratum-tags/*`, Bearer-токен
 *       добавляет сервер, токен не попадает в ответ и в логи, запись выключена без
 *       токена. T-213.
 * @uses index.js (хост-половина бандла)
 * @run node --test infra/dsh-tags/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const MODULE = new URL('../index.js', import.meta.url)
const TOKEN = 'test-tags-token-proxy'

function fakeCtx() {
  const routes = []
  const logs = []
  const ctx = {
    logger: {
      info: (message) => logs.push({ level: 'info', message: String(message) }),
      warn: (message) => logs.push({ level: 'warn', message: String(message) }),
    },
    effect(fn) {
      fn()
      return () => {}
    },
    connection: {
      // Публичный API DSH: ctx.connection.fetch.register(route) → disposer.
      fetch: {
        register(route) {
          routes.push(route)
          return async () => {}
        },
      },
    },
  }
  return { ctx, routes, logs }
}

/** Заглушка моста: пишет вызовы и отдаёт заданный ответ. */
function fakeUpstream(handler) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const call = { url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body }
    calls.push(call)
    const result = await handler(call)
    return new Response(JSON.stringify(result.payload), {
      status: result.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return calls
}

const BODY = {
  ok: true,
  version: '1.18.0',
  updatedAt: 1700000000000,
  totals: { topics: 2, manual: 3, registered: 2, messages: 1, events: 1 },
  tags: [{ tag: 'проект', count: 2, createdAt: 1 }],
  auto: { status: { 'актив': 2, 'архив': 0 }, areas: { workspace: 2 }, sources: { tg: 1, web: 0 } },
  topics: [{ chatId: -1001234567890, threadId: 5, title: 'Сверка', area: 'workspace', status: 'active', sessionId: 'session-5', tags: ['проект'], auto: ['workspace', 'актив'], topicUrl: 'https://t.me/c/1234567890/5', sessionUrl: 'https://agents.offlinenet.io/?session=session-5' }],
  messages: [{ tag: 'проект', chatId: -1001234567890, threadId: 5, messageId: 100, ts: 1, snippet: 'задача #проект', url: 'https://t.me/c/1234567890/5/100', topicTitle: 'Сверка' }],
  events: [{ id: 1, at: 1, action: 'add', tag: 'проект', by: '42', source: 'tg' }],
}

async function loadPlugin() {
  return import(MODULE.href + '?v=' + Math.random())
}

function routeByName(routes, name) {
  return routes.find((route) => route.path === '/api/stratum-tags/' + name)
}

test('маршруты точные, под /api и с нужными методами', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  fakeUpstream(() => ({ payload: BODY }))
  apply(ctx, { token: TOKEN })
  assert.equal(routes.length, 2)
  const state = routeByName(routes, 'state')
  const tag = routeByName(routes, 'tag')
  assert.ok(state && tag, 'оба маршрута зарегистрированы')
  assert.deepEqual(state.methods, ['GET'])
  assert.deepEqual(tag.methods, ['POST'])
  for (const route of routes) {
    assert.match(route.path, /^\/api\//, 'маршрут обязан жить под /api')
    assert.equal(route.requestBody, 'buffered')
  }
})

test('чтение: Bearer добавляет сервер, токен не уходит в ответ', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  const calls = fakeUpstream(() => ({ payload: BODY }))
  apply(ctx, { token: TOKEN, endpoint: 'http://bridge:8098' })
  const state = routeByName(routes, 'state')
  const res = await state.fetch(new Request('http://localhost/api/stratum-tags/state'))
  assert.equal(res.status, 200)
  const text = await res.text()
  assert.ok(!text.includes(TOKEN), 'токен не должен попадать в ответ')
  const body = JSON.parse(text)
  assert.equal(body.ok, true)
  assert.equal(body.tags[0].tag, 'проект')
  assert.deepEqual(body.proxy, { version: '0.1.0', readOnly: false })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'http://bridge:8098/tags/export')
  assert.match(String(calls[0].headers.Authorization), new RegExp('^Bearer ' + TOKEN + '$'))
})

test('без токена чтение идёт через открытый экспорт, запись выключена', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  const calls = fakeUpstream(() => ({ payload: BODY }))
  apply(ctx, { token: '', tokenFile: '/nonexistent/tags-token' })
  const state = routeByName(routes, 'state')
  const res = await state.fetch(new Request('http://localhost/api/stratum-tags/state'))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.proxy.readOnly, true, 'панель обязана знать, что запись выключена')
  assert.equal(calls[0].url, 'http://tgbridge:8098/tags/export')
  assert.equal(calls[0].headers.Authorization, undefined, 'без токена запрос идёт без Authorization')

  const tag = routeByName(routes, 'tag')
  const write = await tag.fetch(new Request('http://localhost/api/stratum-tags/tag', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'add', tag: 'проект', chatId: -1001234567890, threadId: 5 }),
  }))
  assert.equal(write.status, 503)
  assert.equal((await write.json()).error, 'read-only')
})

test('запись: тело уходит в мост как есть, статус моста возвращается', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  const calls = fakeUpstream(() => ({ payload: { ok: true, action: 'add', tag: 'проект', tags: ['проект'] }, status: 200 }))
  apply(ctx, { token: TOKEN })
  const tag = routeByName(routes, 'tag')
  const res = await tag.fetch(new Request('http://localhost/api/stratum-tags/tag', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'add', tag: 'проект', chatId: -1001234567890, threadId: 5 }),
  }))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(calls[0].url, 'http://tgbridge:8098/tags')
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].body), { action: 'add', tag: 'проект', chatId: -1001234567890, threadId: 5 })
})

test('запись: кривое тело — 400, отказ моста — его статус', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  fakeUpstream(() => ({ payload: { ok: false, error: 'forbidden', message: 'Нет права' }, status: 403 }))
  apply(ctx, { token: TOKEN })
  const tag = routeByName(routes, 'tag')

  const bad = await tag.fetch(new Request('http://localhost/api/stratum-tags/tag', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'drop', tag: '' }),
  }))
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'bad-target')

  const forbidden = await tag.fetch(new Request('http://localhost/api/stratum-tags/tag', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'add', tag: 'проект', chatId: -1001234567890, threadId: 5 }),
  }))
  assert.equal(forbidden.status, 403)
  assert.equal((await forbidden.json()).error, 'forbidden')
})

test('allowWrite: false — чтение работает, запись выключена', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  fakeUpstream(() => ({ payload: BODY }))
  apply(ctx, { token: TOKEN, allowWrite: false })
  const state = routeByName(routes, 'state')
  const body = await (await state.fetch(new Request('http://localhost/api/stratum-tags/state'))).json()
  assert.equal(body.proxy.readOnly, true)
  const tag = routeByName(routes, 'tag')
  const res = await tag.fetch(new Request('http://localhost/api/stratum-tags/tag', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'remove', tag: 'проект', chatId: -1001234567890, threadId: 5 }),
  }))
  assert.equal(res.status, 503)
})

test('токен не попадает в логи плагина', async () => {
  const { apply } = await loadPlugin()
  const { ctx, logs } = fakeCtx()
  fakeUpstream(() => ({ payload: BODY }))
  apply(ctx, { token: TOKEN })
  const text = JSON.stringify(logs)
  assert.ok(logs.length > 0, 'плагин пишет строку о монтировании')
  assert.ok(!text.includes(TOKEN), 'значение токена в логах недопустимо')
})

test('мост молчит или отвечает мусором — 502, панель не падает', async () => {
  const { apply } = await loadPlugin()
  const { ctx, routes } = fakeCtx()
  globalThis.fetch = async () => new Response('not json', { status: 200 })
  apply(ctx, { token: TOKEN })
  const state = routeByName(routes, 'state')
  const res = await state.fetch(new Request('http://localhost/api/stratum-tags/state'))
  assert.equal(res.status, 502)
  assert.equal((await res.json()).error, 'upstream')

  globalThis.fetch = async () => {
    throw new Error('connect ECONNREFUSED')
  }
  const down = await state.fetch(new Request('http://localhost/api/stratum-tags/state'))
  assert.equal(down.status, 502)
  assert.equal((await down.json()).error, 'upstream-down')
})
