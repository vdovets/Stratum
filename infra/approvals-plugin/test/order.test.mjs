/**
 * @file test/order.test.mjs
 * @role Маршрут подтверждения: гонка «веб или Telegram» (по умолчанию) и режим
 *       `web-first` (прежний: сначала веб, бот — запасной канал).
 *       2026-12-07: владелец просил видеть подтверждение в обоих местах — добавили
 *       гонку; веб при этом не задерживается ни на миллисекунду.
 * @uses index.js (host-половина плагина)
 * @run node --test infra/approvals-plugin/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)

/** Контекст-заглушка: отдаёт зарегистрированный обработчик и его опции. */
function fakeCtx() {
  const handlers = new Map()
  const options = new Map()
  return {
    ctx: { on: (event, handler, opts) => { handlers.set(event, handler); options.set(event, opts) } },
    handlers,
    options,
  }
}

/** Перехватить fetch на время теста. */
function stubFetch(impl) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), signal: options.signal })
    return impl(url, options)
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

const traceDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'approval-trace-'))
const json = (body) => new Response(JSON.stringify(body), { status: 200 })
const request = (extra = {}) => ({
  agent: { session: { header: { id: 's1' } } },
  toolName: 'bash',
  callId: 'c1',
  ...extra,
})

/** Обещание, которое разрешится позже — вручную. */
function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('слушатель встаёт первым в цепочке и по умолчанию работает гонкой', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers, options } = fakeCtx()
  apply(ctx, { tracePath: path.join(traceDir(), 'trace.log') })
  assert.ok(handlers.has('approval/request'))
  assert.deepEqual(options.get('approval/request'), { prepend: true })
})

test('гонка: ответ Telegram пришёл первым — он и есть исход', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const calls = stubFetch(async () => json({ outcome: 'allowed-once' }))
  const web = deferred()
  try {
    apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath: path.join(traceDir(), 't.log') })
    const outcome = await handlers.get('approval/request')(request(), () => web.promise)
    assert.equal(outcome, 'allowed-once')
    assert.equal(calls.calls.length, 1)
    assert.equal(calls.calls[0].body.race, true)
    assert.equal(calls.calls[0].body.sessionId, 's1')
  } finally {
    calls.restore()
    web.resolve('rejected')
  }
})

test('гонка: ответ веба пришёл первым — бот снимается, исход веба', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const bridge = deferred()
  let bridgeSignal = null
  const calls = stubFetch((url, options) => {
    bridgeSignal = options.signal
    return bridge.promise
  })
  try {
    apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath: path.join(traceDir(), 't.log') })
    const pending = handlers.get('approval/request')(request(), async () => 'allowed-once')
    // веб ответил раньше моста
    const outcome = await pending
    assert.equal(outcome, 'allowed-once')
    assert.equal(bridgeSignal.aborted, true)
  } finally {
    calls.restore()
    bridge.reject(new Error('aborted'))
  }
})

test('гонка: мост без темы — решает веб', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const calls = stubFetch(async () => json({ outcome: 'unavailable' }))
  try {
    apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath: path.join(traceDir(), 't.log') })
    const outcome = await handlers.get('approval/request')(request(), async () => 'rejected')
    assert.equal(outcome, 'rejected')
  } finally {
    calls.restore()
  }
})

test('гонка: вкладки нет — решает Telegram', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const calls = stubFetch(async () => json({ outcome: 'rejected' }))
  try {
    apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath: path.join(traceDir(), 't.log') })
    const outcome = await handlers.get('approval/request')(request(), async () => 'unavailable')
    assert.equal(outcome, 'rejected')
  } finally {
    calls.restore()
  }
})

test('web-first: веб ответил — бот не спрашивается', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const calls = stubFetch(async () => { throw new Error('бот не должен вызываться') })
  try {
    apply(ctx, { mode: 'web-first', endpoint: 'http://bot.invalid/approval', tracePath: path.join(traceDir(), 't.log') })
    const outcome = await handlers.get('approval/request')(request(), async () => 'allowed-once')
    assert.equal(outcome, 'allowed-once')
    assert.equal(calls.calls.length, 0)
  } finally {
    calls.restore()
  }
})

test('web-first: веб недоступен — вопрос уходит в бота', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const tracePath = path.join(traceDir(), 'trace.log')
  const calls = stubFetch(async () => json({ outcome: 'rejected' }))
  try {
    apply(ctx, { mode: 'web-first', endpoint: 'http://bot.invalid/approval', tracePath })
    const outcome = await handlers.get('approval/request')(request({ reason: 'проверка' }), async () => 'unavailable')
    assert.equal(outcome, 'rejected')
    assert.equal(calls.calls.length, 1)
    assert.match(fs.readFileSync(tracePath, 'utf8'), /request bash session=s1/)
  } finally {
    calls.restore()
  }
})

test('web-first: бот упал — управление возвращается дальше по цепочке', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const tracePath = path.join(traceDir(), 'trace.log')
  const calls = stubFetch(async () => { throw new Error('ECONNREFUSED') })
  try {
    apply(ctx, { mode: 'web-first', endpoint: 'http://bot.invalid/approval', tracePath })
    const outcome = await handlers.get('approval/request')(request({ toolName: 'plugin_manager' }), async () => 'unavailable')
    assert.equal(outcome, 'unavailable')
    assert.match(fs.readFileSync(tracePath, 'utf8'), /failed ECONNREFUSED/)
  } finally {
    calls.restore()
  }
})
