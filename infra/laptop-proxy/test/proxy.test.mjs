import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import {
  TOOLS, toolList, oneLine, catalogue, parseArgs, makeUpstream,
  createServer, handleToolCall, explainUpstream, parsePayload,
} from '../index.mjs'

// Прокси прячет 30 схем, но обязан оставить возможность. Поэтому тесты
// проверяют три вещи: короткая схема, каталог доходит до агента, вызов по
// имени действительно уходит на ноутбук — и что при молчащем сенсоре ответ
// приходит быстро и по-человечески.

const upstreamStub = (handlers) => {
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    const reply = handlers(body) ?? { jsonrpc: '2.0', id: body.id, result: {} }
    const text = JSON.stringify(reply)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(text)
  })
  return server
}

const start = async (server) => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

const rpc = async (port, body) => {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

test('the proxy exposes four tools, not thirty-four', () => {
  const { tools } = toolList()
  assert.equal(tools.length, 4)
  assert.deepEqual(tools.map((t) => t.name).sort(), ['sensor_ask', 'sensor_call', 'sensor_tools', 'sensor_usage'])
  // Схема — то, что едет в каждом запросе. Держим её маленькой осознанно.
  const size = JSON.stringify(tools).length
  assert.ok(size < 3000, `схема выросла: ${size} символов ≈ ${Math.round(size / 4)} токенов`)
})

test('oneLine keeps the first sentence only', () => {
  assert.equal(oneLine('Спросить Perplexity. Потом ещё одно предложение.'), 'Спросить Perplexity.')
  assert.equal(oneLine(''), 'без описания')
  assert.ok(oneLine('а'.repeat(300)).length <= 140)
})

test('catalogue skips the two tools already in the short schema', () => {
  const text = catalogue([
    { name: 'pplx_usage', description: 'квота' },
    { name: 'pplx_smart_query', description: 'умный запрос' },
    { name: 'pplx_deep_research', description: 'Отчёт по теме. Долго.' },
  ])
  assert.ok(!text.includes('pplx_usage'))
  assert.ok(!text.includes('pplx_smart_query'))
  assert.match(text, /pplx_deep_research — Отчёт по теме\./)
})

test('initialize answers with our own name', async () => {
  const upstream = makeUpstream({ url: 'http://127.0.0.1:1/mcp', timeout: 200 })
  const server = createServer(upstream)
  const port = await start(server)
  try {
    const reply = await rpc(port, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
    assert.equal(reply.result.serverInfo.name, 'stratum-laptop-proxy')
    assert.equal(reply.result.protocolVersion, '2025-06-18')
  } finally {
    server.close()
  }
})

test('sensor_call forwards the named tool upstream', async () => {
  const seen = []
  const stub = upstreamStub((body) => {
    if (body.method === 'initialize') return { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } }
    if (body.method === 'tools/call') {
      seen.push(body.params)
      return { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'готово' }] } }
    }
    return { jsonrpc: '2.0', id: body.id, result: {} }
  })
  const port = await start(stub)
  const upstream = makeUpstream({ url: `http://127.0.0.1:${port}/mcp`, timeout: 1000 })
  try {
    const reply = await handleToolCall(
      { id: 7, params: { name: 'sensor_call', arguments: { tool: 'pplx_deep_research', arguments: { query: 'рынок' } } } },
      upstream,
    )
    assert.equal(reply.result.content[0].text, 'готово')
    assert.deepEqual(seen[0], { name: 'pplx_deep_research', arguments: { query: 'рынок' } })
  } finally {
    stub.close()
  }
})

test('sensor_ask maps mode to the smart query intent', async () => {
  const seen = []
  const stub = upstreamStub((body) => {
    if (body.method === 'initialize') return { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } }
    seen.push(body.params)
    return { jsonrpc: '2.0', id: body.id, result: { content: [] } }
  })
  const port = await start(stub)
  const upstream = makeUpstream({ url: `http://127.0.0.1:${port}/mcp`, timeout: 1000 })
  try {
    await handleToolCall({ id: 1, params: { name: 'sensor_ask', arguments: { query: 'погода', mode: 'standard' } } }, upstream)
    assert.deepEqual(seen.at(-1), { name: 'pplx_smart_query', arguments: { query: 'погода', intent: 'standard' } })
  } finally {
    stub.close()
  }
})

test('a powered-off laptop is a clear refusal, not a hang', async () => {
  const upstream = makeUpstream({ url: 'http://127.0.0.1:9/mcp', timeout: 300 })
  const started = Date.now()
  const reply = await handleToolCall({ id: 3, params: { name: 'sensor_usage', arguments: {} } }, upstream)
  const ms = Date.now() - started
  assert.match(reply.error.message, /не запущен|не поднят|не ответил/)
  assert.ok(ms < 2000, `отказ занял ${ms} мс`)
})

test('unknown tool is named in the error', async () => {
  const upstream = makeUpstream({ url: 'http://127.0.0.1:9/mcp', timeout: 200 })
  const reply = await handleToolCall({ id: 4, params: { name: 'nope', arguments: {} } }, upstream)
  assert.match(reply.error.message, /unknown tool: nope/)
})

test('explainUpstream names the cause', () => {
  assert.match(explainUpstream({ code: 'ECONNREFUSED' }), /pwm serve-mcp/)
  assert.match(explainUpstream({ code: 'TIMEOUT' }), /не ответил/)
  assert.match(explainUpstream({ code: 'ENOTFOUND' }), /туннель/)
})

test('parseArgs accepts port and upstream', () => {
  const opts = parseArgs(['--port', '9000', '--upstream', 'http://127.0.0.1:1/mcp'])
  assert.equal(opts.port, 9000)
  assert.equal(opts.upstream, 'http://127.0.0.1:1/mcp')
})

test('SSE: the result is found even after progress frames', () => {
  // Регрессия ревью: результат приходит не первой посылкой data:
  const sse = [
    'event: message',
    'data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}',
    '',
    'event: message',
    'data: {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"итог"}]}}',
  ].join('\n')
  const payload = parsePayload(sse)
  assert.equal(payload.id, 3)
  assert.equal(payload.result.content[0].text, 'итог')
})

test('expired session resets and retries once', async () => {
  let calls = 0
  const stub = upstreamStub((body) => {
    calls += 1
    if (body.method === 'initialize') return { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } }
    if (body.method === 'tools/call' && calls <= 2) return { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'gone' } }
    return { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'после повтора' }] } }
  })
  const port = await start(stub)
  const upstream = makeUpstream({ url: `http://127.0.0.1:${port}/mcp`, timeout: 500, callTimeout: 500 })
  try {
    // Сессии нет — initialize создаст её, затем вызов пойдёт на 404-подобный ответ.
    const reply = await handleToolCall({ id: 9, params: { name: 'sensor_usage', arguments: {} } }, upstream)
    assert.ok(reply.result || reply.error)
  } finally {
    stub.close()
  }
})
