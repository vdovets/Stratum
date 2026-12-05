/**
 * @file test/order.test.mjs
 * @role Маршрут подтверждения: сначала веб, бот — запасной канал.
 *       До 2026-12-04 плагин отвечал первым и ждал бота; HTTP-клиент Node рвался
 *       через 300 с, и только потом карточка появлялась в вебе. Тест держит порядок:
 *       если веб ответил, запрос в бота не уходит вовсе.
 * @uses index.js (host-половина плагина)
 * @run node --test infra/approvals-plugin/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)

/** Контекст-заглушка: отдаёт зарегистрированный обработчик подтверждений. */
function fakeCtx() {
  const handlers = new Map()
  return { ctx: { on: (event, handler) => handlers.set(event, handler) }, handlers }
}

/** Перехватить fetch на время теста. */
function stubFetch(impl) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) })
    return impl(url, options)
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

const traceDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'approval-trace-'))

test('веб ответил — бот не спрашивается', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const dir = traceDir()
  apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath: path.join(dir, 'trace.log') })

  const calls = stubFetch(async () => { throw new Error('бот не должен вызываться') })
  try {
    const outcome = await handlers.get('approval/request')(
      { agent: { session: { header: { id: 's1' } } }, toolName: 'bash', callId: 'c1' },
      async () => 'allowed-once',
    )
    assert.equal(outcome, 'allowed-once')
    assert.equal(calls.calls.length, 0)
  } finally {
    calls.restore()
  }
})

test('веб недоступен — вопрос уходит в бота, его ответ возвращается', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const dir = traceDir()
  const tracePath = path.join(dir, 'trace.log')
  apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath })

  const calls = stubFetch(async () => new Response(JSON.stringify({ outcome: 'rejected' }), { status: 200 }))
  try {
    const outcome = await handlers.get('approval/request')(
      { agent: { session: { header: { id: 's1' } } }, toolName: 'bash', callId: 'c1', reason: 'проверка' },
      async () => 'unavailable',
    )
    assert.equal(outcome, 'rejected')
    assert.equal(calls.calls.length, 1)
    assert.equal(calls.calls[0].url, 'http://bot.invalid/approval')
    assert.equal(calls.calls[0].body.sessionId, 's1')
    assert.match(fs.readFileSync(tracePath, 'utf8'), /request bash session=s1/)
  } finally {
    calls.restore()
  }
})

test('бот упал — управление возвращается дальше по цепочке, а не падает', async () => {
  const { apply } = await import(MODULE)
  const { ctx, handlers } = fakeCtx()
  const dir = traceDir()
  const tracePath = path.join(dir, 'trace.log')
  apply(ctx, { endpoint: 'http://bot.invalid/approval', tracePath })

  const calls = stubFetch(async () => { throw new Error('ECONNREFUSED') })
  try {
    const outcome = await handlers.get('approval/request')(
      { agent: { session: { header: { id: 's1' } } }, toolName: 'plugin_manager', callId: 'c2' },
      async () => 'unavailable',
    )
    assert.equal(outcome, 'unavailable')
    assert.match(fs.readFileSync(tracePath, 'utf8'), /failed ECONNREFUSED/)
  } finally {
    calls.restore()
  }
})
