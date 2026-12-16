import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TOOLS, toolList, oneLine, loadConfig, makeGateway, createServer } from '../gateway/index.mjs'

const stub = (handlers) => http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  const reply = handlers(body) ?? { jsonrpc: '2.0', id: body.id, result: {} }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply))
})
const start = async (server) => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port }
const rpc = async (port, body) => {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return JSON.parse(await res.text())
}
const answer = (body) => body.method === 'tools/list'
  ? { tools: [{ name: body.params?.x || 'a', description: 'Первое предложение. Второе.' }] }
  : { content: [{ type: 'text', text: 'ok:' + body.params?.name }] }

test('4 мета-инструмента и маленькая схема', () => {
  const { tools } = toolList()
  assert.equal(tools.length, 4)
  assert.deepEqual(tools.map((t) => t.name).sort(), ['mcp_call', 'mcp_servers', 'mcp_status', 'mcp_tools'])
  const size = JSON.stringify(tools).length
  assert.ok(size < 2000, `схема выросла: ${size} символов`)
})

test('oneLine: первая фраза и предел 140', () => {
  assert.equal(oneLine('Спросить. Ещё.'), 'Спросить.')
  assert.ok(oneLine('а'.repeat(300)).length <= 140)
  assert.equal(oneLine(''), 'без описания')
})

test('loadConfig: серверы, headers через env', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gw-'))
  const p = join(dir, 'c.json'); writeFileSync(p, JSON.stringify({ servers: { plane: { url: 'http://x/mcp', headers: { authorization: 'Bearer ${GW_TEST_TOKEN}' } } } }))
  process.env.GW_TEST_TOKEN = 'secret-1'
  const cfg = loadConfig(p)
  assert.equal(cfg.servers.plane.url, 'http://x/mcp')
  assert.equal(cfg.servers.plane.headers.authorization, 'Bearer secret-1')
  assert.deepEqual(loadConfig('/nope').servers, {})
})

test('gateway: каталог по серверам, фильтр и вызов по имени', async () => {
  const a = stub((b) => b.method === 'tools/list' ? { jsonrpc: '2.0', id: b.id, result: { tools: [{ name: 'get_issue', description: 'Достать задачу. Лишнее.' }, { name: 'list_projects', description: 'Список проектов.' }] } } : b.method === 'tools/call' ? { jsonrpc: '2.0', id: b.id, result: { content: [{ type: 'text', text: 'called:' + b.params.name }] } } : { jsonrpc: '2.0', id: b.id, result: {} })
  const portA = await start(a)
  const gw = makeGateway({ plane: { url: `http://127.0.0.1:${portA}/mcp` } })
  const srv = createServer(gw); srv.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port
  const init = await rpc(port, { jsonrpc: '2.0', id: 1, method: 'initialize' })
  assert.equal(init.result.serverInfo.name, 'spiral-home-mcp-gateway')
  const list = await rpc(port, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
  assert.equal(list.result.tools.length, 4)
  const all = await rpc(port, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mcp_tools', arguments: {} } })
  assert.match(all.result.content[0].text, /plane\/get_issue — Достать задачу\./)
  assert.doesNotMatch(all.result.content[0].text, /Лишнее/)
  const filtered = await rpc(port, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mcp_tools', arguments: { query: 'project' } } })
  assert.match(filtered.result.content[0].text, /list_projects/)
  const call = await rpc(port, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'plane', tool: 'get_issue', arguments: { id: 1 } } } })
  assert.equal(call.result.content[0].text, 'called:get_issue')
  const bad = await rpc(port, { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'nope', tool: 'x' } } })
  assert.ok(bad.error && /неизвестный сервер/.test(bad.error.message))
  const status = await rpc(port, { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'mcp_status', arguments: {} } })
  assert.match(status.result.content[0].text, /plane: ok, инструментов 2/)
  const servers = await rpc(port, { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'mcp_servers', arguments: {} } })
  assert.equal(servers.result.content[0].text, 'plane')
  a.close(); srv.close()
})

test('gateway: пустой конфиг не падает', async () => {
  const gw = makeGateway({})
  const s = createServer(gw); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const port = s.address().port
  const servers = await rpc(port, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'mcp_servers', arguments: {} } })
  assert.equal(servers.result.content[0].text, 'серверы не настроены')
  const tools = await rpc(port, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'mcp_tools', arguments: {} } })
  assert.equal(tools.result.content[0].text, 'ничего не найдено')
  s.close()
})
