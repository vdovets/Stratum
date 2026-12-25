import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, requestKey, usageTokens } from '../index.js'

function env(config) {
  const handlers = new Map()
  const routes = []
  const ctx = {
    on: (name, fn) => handlers.set(name, fn),
    connection: { fetch: { register: (r) => routes.push(r) } },
    logger: { warn: () => {} },
  }
  const plugin = apply(ctx, config)
  return { handlers, routes, plugin, stream: handlers.get('llm/stream') }
}

async function collect(iterable) {
  const chunks = []
  for await (const chunk of iterable) chunks.push(chunk)
  return chunks
}

function* source(chunks) {
  for (const chunk of chunks) yield chunk
}

const BASE = { provider: 'deepseek', model: 'deepseek-chat', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], purpose: 'chat' }
const OK = [
  { type: 'block-start', index: 0, blockType: 'text' },
  { type: 'text-delta', index: 0, text: 'ok' },
  { type: 'block-end', index: 0, block: { type: 'text', text: 'ok' } },
  { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
  { type: 'finish', reason: { kind: 'stop' } },
]

test('policy: deny model/provider/route without calling provider', async () => {
  const e = env({ denyModels: ['banned'], denyProviders: ['evil'], denyRoutes: ['^x/'] })
  let called = 0
  const next = () => { called++; return source(OK) }
  for (const options of [
    { ...BASE, model: 'banned' },
    { ...BASE, provider: 'evil' },
    { ...BASE, provider: 'x', model: 'y' },
  ]) {
    const chunks = await collect(e.stream(options, next))
    assert.equal(chunks.at(-1).type, 'finish')
    assert.deepEqual(chunks.at(-1).reason, { kind: 'stop' })
    assert.match(chunks.find((c) => c.type === 'text-delta').text, /отклонён политикой/)
  }
  assert.equal(called, 0)
  assert.equal(e.plugin.stats.denied, 3)
  assert.equal(e.plugin.stats.byModule.chat.denied, 3)
})

test('tokens are accounted per module from usage chunks', async () => {
  const e = env({})
  await collect(e.stream({ ...BASE, purpose: 'session-title' }, () => source(OK)))
  assert.equal(e.plugin.stats.tokens, 15)
  assert.equal(e.plugin.stats.byModule['session-title'].tokens, 15)
  assert.equal(e.plugin.stats.requests, 1)
  await collect(e.stream({ ...BASE, purpose: 'session-title' }, () => source([{ type: 'usage', usage: { inputTokens: 2, outputTokens: 3, cacheReadTokens: 4, cacheWriteTokens: 1 } }, { type: 'finish', reason: { kind: 'stop' } }])))
  assert.equal(e.plugin.stats.byModule['session-title'].tokens, 25)
  assert.equal(usageTokens(null), 0)
})

test('cache: replay identical request, count saved tokens; cache disabled by default', async () => {
  const off = env({})
  let called = 0
  await collect(off.stream(BASE, () => { called++; return source(OK) }))
  await collect(off.stream(BASE, () => { called++; return source(OK) }))
  assert.equal(called, 2)
  assert.equal(off.plugin.stats.cacheHits, 0)

  const e = env({ cache: { enabled: true, maxEntries: 2 } })
  let providerCalls = 0
  const first = await collect(e.stream(BASE, () => { providerCalls++; return source(OK) }))
  const second = await collect(e.stream(BASE, () => { providerCalls++; return source(OK) }))
  assert.equal(providerCalls, 1)
  assert.deepEqual(second, first)
  assert.equal(e.plugin.stats.cacheHits, 1)
  assert.equal(e.plugin.stats.savedTokens, 15)
  assert.equal(e.plugin.stats.byModule.chat.savedTokens, 15)
  assert.notEqual(requestKey(BASE), requestKey({ ...BASE, model: 'other' }))
})

test('cache: skipped when tools are present or call is not a clean stop', async () => {
  const e = env({ cache: { enabled: true } })
  let calls = 0
  const withTools = { ...BASE, tools: [{ name: 't', description: 'd', parameters: {} }] }
  await collect(e.stream(withTools, () => { calls++; return source(OK) }))
  await collect(e.stream(withTools, () => { calls++; return source(OK) }))
  const toolCall = [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id: 'c1', name: 't', argumentsDelta: '{}' },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
  await collect(e.stream(BASE, () => { calls++; return source(toolCall) }))
  await collect(e.stream(BASE, () => { calls++; return source(toolCall) }))
  assert.equal(calls, 4)
  assert.equal(e.plugin.stats.cacheHits, 0)
})

test('state route reports version, cache and per-module stats', async () => {
  const e = env({ denyModels: ['banned'], cache: { enabled: true } })
  await collect(e.stream(BASE, () => source(OK)))
  await collect(e.stream({ ...BASE, model: 'banned' }, () => source(OK)))
  assert.equal(e.routes.length, 1)
  assert.equal(e.routes[0].path, '/api/stratum-ai-proxy/state')
  const res = await e.routes[0].fetch()
  const data = await res.json()
  assert.equal(data.ok, true)
  assert.equal(data.version, '0.1.0')
  assert.equal(data.enabled, true)
  assert.equal(data.cache.enabled, true)
  assert.equal(data.stats.tokens, 15)
  assert.equal(data.stats.denied, 1)
  assert.ok(data.stats.byModule.chat)
})

test('disabled plugin passes the call through untouched', async () => {
  const e = env({ enabled: false })
  const chunks = await collect(e.stream(BASE, () => source(OK)))
  assert.deepEqual(chunks, OK)
  assert.equal(e.plugin.stats.requests, 0)
})
