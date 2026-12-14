import { test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { parseArgs, explain, tcpCheck, schemaCost } from '../probe.mjs'

const opts = { host: '172.20.0.1', port: 8410, timeout: 200 }

test('explain names the cause for each socket code', () => {
  assert.match(explain('ECONNREFUSED', opts), /туннель не поднят/)
  assert.match(explain('ETIMEDOUT', opts), /нет ответа/)
  assert.match(explain('ENETUNREACH', opts), /docker-мост/)
  assert.match(explain('WEIRD', opts), /ошибка WEIRD/)
  assert.match(explain('ECONNRESET', opts), /MCP-демон на ноутбуке не запущен/)
  assert.match(explain('UND_ERR_SOCKET', opts), /MCP-демон/)
  assert.match(explain('HTTP_REFUSED', opts), /MCP-демон/)
})

test('parseArgs keeps defaults and reads numbers', () => {
  const parsed = parseArgs(['--port', '9000', '--timeout', '10', '--json', '--initialize'])
  assert.equal(parsed.port, 9000)
  assert.equal(parsed.timeout, 10)
  assert.equal(parsed.json, true)
  assert.equal(parsed.initialize, true)
  assert.equal(parseArgs([]).host, '172.20.0.1')
})

test('tcpCheck refuses a closed port instead of hanging', async () => {
  const server = net.createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))

  const started = Date.now()
  const result = await tcpCheck({ host: '127.0.0.1', port, timeout: 2000 })
  assert.equal(result.ok, false)
  assert.ok(['ECONNREFUSED', 'PROBE_TIMEOUT'].includes(result.code))
  assert.match(result.reason, /мост|туннель|нет ответа|отклонено/)
  assert.ok(Date.now() - started < 2000, 'probe must not wait for the full timeout on refusal')
})

test('tcpCheck sees an open port and reports milliseconds', async () => {
  const server = net.createServer((socket) => socket.end())
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const result = await tcpCheck({ host: '127.0.0.1', port, timeout: 2000 })
  await new Promise((resolve) => server.close(resolve))
  assert.equal(result.ok, true)
  assert.equal(typeof result.ms, 'number')
})

test('schemaCost counts the same way as token-report', () => {
  const tools = [{ name: 'a', description: 'bb' }, { name: 'c' }]
  const cost = schemaCost(tools)
  const chars = tools.reduce((sum, t) => sum + JSON.stringify(t).length, 0)
  assert.equal(cost.tools, 2)
  assert.equal(cost.chars, chars)
  assert.equal(cost.tokens, Math.round(chars / 4))
})
