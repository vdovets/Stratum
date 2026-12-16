import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeGateway, makeStdioUpstream } from '../gateway/index.mjs'

const stub = `const readline = require('node:readline')
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', (line) => {
  let m; try { m = JSON.parse(line) } catch { return }
  if (m.id === undefined) return
  if (m.method === 'initialize') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'stub' } } }))
  else if (m.method === 'tools/list') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'echo', description: 'Эхо. Лишнее.' }] } }))
  else if (m.method === 'tools/call') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'stdin:' + JSON.stringify(m.params && m.params.arguments) }] } }))
  else console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: {} }))
})
`
const stubFile = '/tmp/gw-stdio-stub.js'
import { writeFileSync } from 'node:fs'
writeFileSync(stubFile, stub)

test('makeStdioUpstream: initialize + tools/list + tools/call', async () => {
  const u = makeStdioUpstream({ command: process.execPath, args: [stubFile] })
  const list = await u.rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  assert.equal(list.ok, true)
  assert.equal(list.payload.result.tools[0].name, 'echo')
  const call = await u.rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { a: 1 } } })
  assert.equal(call.payload.result.content[0].text, 'stdin:{"a":1}')
})

test('gateway routes stdio upstream: mcp_tools and mcp_call', async () => {
  const gw = makeGateway({ plane: { command: process.execPath, args: [stubFile] } })
  const tools = await gw.handle({ id: 2, params: { name: 'mcp_tools', arguments: {} } })
  assert.match(tools.result.content[0].text, /plane\/echo — Эхо\./)
  assert.doesNotMatch(tools.result.content[0].text, /Лишнее/)
  const call = await gw.handle({ id: 3, params: { name: 'mcp_call', arguments: { server: 'plane', tool: 'echo', arguments: { x: 2 } } } })
  assert.equal(call.result.content[0].text, 'stdin:{"x":2}')
})
