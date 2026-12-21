import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { makeGateway, createServer } from '../gateway/index.mjs'

const start = async (server) => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port }
const stub = (name) => http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  const reply = body.method === 'tools/list'
    ? { jsonrpc: '2.0', id: body.id, result: { tools: [{ name: `${name}_tool`, description: 'Инструмент заглушки.' }] } }
    : body.method === 'tools/call'
      ? { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `${name}:${body.params.name}` }] } }
      : { jsonrpc: '2.0', id: body.id, result: {} }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply))
})

const rpc = async (port, body) => {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return JSON.parse(await res.text())
}
const admin = async (port, method, body) => {
  const res = await fetch(`http://127.0.0.1:${port}/admin/servers`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  return { status: res.status, body: await res.json() }
}

test('gateway: тумблеры только для управляемых серверов шлюза', async () => {
  const s1 = stub('a'); const s2 = stub('b')
  const p1 = await start(s1); const p2 = await start(s2)
  const gw = makeGateway({ a: { url: `http://127.0.0.1:${p1}/mcp` }, b: { url: `http://127.0.0.1:${p2}/mcp` } })
  const srv = createServer(gw); srv.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port
  const list = await admin(port, 'GET')
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.servers.map((s) => s.name).sort(), ['a', 'b'])
  assert.equal(list.body.servers.every((s) => s.enabled), true)

  const off = await admin(port, 'POST', { server: 'a', enabled: false })
  assert.equal(off.status, 200)
  assert.deepEqual(off.body, { ok: true, server: 'a', enabled: false })
  const shown = await admin(port, 'GET')
  assert.equal(shown.body.servers.find((s) => s.name === 'a').enabled, false)

  const status = await rpc(port, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'mcp_servers', arguments: {} } })
  assert.match(status.result.content[0].text, /a: выключен/)
  assert.match(status.result.content[0].text, /b: ok, инструментов 1/)
  const tools = await rpc(port, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'mcp_tools', arguments: { server: 'a' } } })
  assert.match(tools.result.content[0].text, /a: выключен/)
  const call = await rpc(port, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'a', tool: 'a_tool' } } })
  assert.ok(call.error)
  assert.match(call.error.message, /выключен/)
  const stillB = await rpc(port, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'b', tool: 'b_tool' } } })
  assert.equal(stillB.result.content[0].text, 'b:b_tool')

  assert.equal((await admin(port, 'POST', { server: 'nope', enabled: false })).status, 400)
  assert.equal((await admin(port, 'POST', { server: 'a', enabled: 'no' })).status, 400)
  const on = await admin(port, 'POST', { server: 'a', enabled: true })
  assert.equal(on.status, 200)
  const callAgain = await rpc(port, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'a', tool: 'a_tool' } } })
  assert.equal(callAgain.result.content[0].text, 'a:a_tool')
  s1.close(); s2.close(); srv.close()
})

test('gateway: падение upstream не блокирует остальные серверы', async () => {
  const good = stub('good'); const pg = await start(good)
  const gw = makeGateway({ down: { url: 'http://127.0.0.1:1/mcp', timeout: 300 }, good: { url: `http://127.0.0.1:${pg}/mcp` } })
  const srv = createServer(gw); srv.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port
  const status = await rpc(port, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'mcp_servers', arguments: {} } })
  assert.match(status.result.content[0].text, /down: .*(недоступен|ошибка)/)
  assert.match(status.result.content[0].text, /good: ok, инструментов 1/)
  const tools = await rpc(port, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'mcp_tools', arguments: {} } })
  assert.match(tools.result.content[0].text, /good\/good_tool/)
  const down = await rpc(port, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'down', tool: 'x' } } })
  assert.ok(down.error)
  const ok = await rpc(port, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'good', tool: 'good_tool' } } })
  assert.equal(ok.result.content[0].text, 'good:good_tool')
  const notFound = await fetch(`http://127.0.0.1:${port}/nope`)
  assert.equal(notFound.status, 404)
  good.close(); srv.close()
})
