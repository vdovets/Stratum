import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { listMcpServers, toggleMcpServer, gatewayAdminBase } from '../mcp-servers.mjs'

const stub = (handlers) => http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null
  const reply = handlers(req, body) || { status: 200, body: { ok: true } }
  res.writeHead(reply.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply.body))
})
const start = async (server) => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port }

test('mcp-servers: список и тумблер через админ-маршруты шлюза', async () => {
  let toggles = 0
  const s = stub((req, body) => {
    if (req.method === 'GET' && req.url === '/admin/servers') return { status: 200, body: { ok: true, servers: [{ name: 'plane', enabled: true }, { name: 'search', enabled: false }, { name: 'bad name', enabled: true }] } }
    if (req.method === 'POST' && req.url === '/admin/servers') { toggles += 1; return { status: 200, body: { ok: true, server: body.server, enabled: body.enabled } } }
    return { status: 404, body: { ok: false, error: 'nope' } }
  })
  const port = await start(s); const base = `http://127.0.0.1:${port}`
  const list = await listMcpServers({ base })
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.servers, [{ name: 'plane', enabled: true }, { name: 'search', enabled: false }])
  const off = await toggleMcpServer({ base, server: 'plane', enabled: false })
  assert.equal(off.status, 200)
  assert.deepEqual(off.body, { ok: true, server: 'plane', enabled: false })
  assert.equal(toggles, 1)
  assert.equal((await toggleMcpServer({ base, server: 'bad name', enabled: true })).status, 400)
  assert.equal((await toggleMcpServer({ base, server: 'plane', enabled: 'no' })).status, 400)
  s.close()
})

test('mcp-servers: недоступный шлюз и ошибка шлюза не бросают исключение', async () => {
  const downServer = stub(() => ({ status: 500, body: { ok: false } })); const downPort = await start(downServer); const base = `http://127.0.0.1:${downPort}`
  const bad = await listMcpServers({ base })
  assert.equal(bad.status, 502)
  assert.equal(bad.body.ok, false)
  assert.equal(bad.body.error, 'gateway-response')
  const rejected = await toggleMcpServer({ base, server: 'plane', enabled: false })
  assert.equal(rejected.status, 502)
  const closed = await listMcpServers({ base: 'http://127.0.0.1:1', timeoutMs: 200 })
  assert.equal(closed.status, 503)
  assert.equal(closed.body.error, 'gateway-unavailable')
  assert.equal((await toggleMcpServer({ base: 'http://127.0.0.1:1', server: 'plane', enabled: true, timeoutMs: 200 })).status, 503)
  downServer.close()
})

test('gatewayAdminBase: явный URL, из MCP URL и значение по умолчанию', () => {
  const saved = { a: process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL, m: process.env.SPIRAL_MCP_GATEWAY_URL }
  try {
    delete process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL; delete process.env.SPIRAL_MCP_GATEWAY_URL
    assert.equal(gatewayAdminBase({}), 'http://spiral-gateway:8413')
    process.env.SPIRAL_MCP_GATEWAY_URL = 'http://gw:9000/mcp'
    assert.equal(gatewayAdminBase({}), 'http://gw:9000')
    process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL = 'http://admin:1/'
    assert.equal(gatewayAdminBase({}), 'http://admin:1')
  } finally {
    if (saved.a === undefined) delete process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL; else process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL = saved.a
    if (saved.m === undefined) delete process.env.SPIRAL_MCP_GATEWAY_URL; else process.env.SPIRAL_MCP_GATEWAY_URL = saved.m
  }
})
