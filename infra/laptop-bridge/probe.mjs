#!/usr/bin/env node
// Probe the laptop bridge from inside the dsh container.
//
// Acceptance #1 and #3 of the bridge session: a working tunnel answers, and a
// powered-off laptop gives a clear refusal instead of a hang. Therefore every
// wait here is bounded and the failure text names the cause.
//
// Usage:
//   node infra/laptop-bridge/probe.mjs                 # tcp check + timing
//   node infra/laptop-bridge/probe.mjs --json          # machine-readable
//   node infra/laptop-bridge/probe.mjs --initialize    # MCP handshake (serverInfo)
//   node infra/laptop-bridge/probe.mjs --tools         # handshake + tool names
//   node infra/laptop-bridge/probe.mjs --call pplx_usage            # call a tool
//   node infra/laptop-bridge/probe.mjs --call pplx_query --args '{"query":"x"}'
//   node infra/laptop-bridge/probe.mjs --port 8410 --host 172.20.0.1 --timeout 3000

import net from 'node:net'

const DEFAULTS = { host: '172.20.0.1', port: 8410, timeout: 3000, path: '/mcp' }
const PROTOCOL = '2025-06-18'

export function parseArgs(argv) {
  const out = { ...DEFAULTS, json: false, initialize: false, tools: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--initialize') out.initialize = true
    else if (a === '--tools') out.tools = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a.startsWith('--')) {
      const key = a.slice(2)
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`missing value for ${a}`)
      out[key] = key === 'port' || key === 'timeout' ? Number(value) : value
      i += 1
    } else throw new Error(`unexpected argument: ${a}`)
  }
  return out
}

// Human sentence for a socket error. Kept separate so a test can pin it.
export function explain(code, opts) {
  const where = `${opts.host}:${opts.port}`
  switch (code) {
    case 'ECONNREFUSED':
      return `${where} — соединение отклонено: туннель не поднят (ноутбук выключен или ssh-сессия закрыта)`
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return `${where} — адрес недоступен: контейнер не видит docker-мост, проверьте сеть 172.20.0.0/16`
    case 'ETIMEDOUT':
    case 'PROBE_TIMEOUT':
      return `${where} — нет ответа за ${opts.timeout} мс: порт слушается, но приложение на ноутбуке молчит`
    case 'ENOTFOUND':
      return `${where} — имя не разрешается`
    // Порт туннеля открыт (sshd сервера слушает), но за ним никто не отвечает:
    // на ноутбуке не запущен демон MCP. Это типичная ошибка порядка шагов.
    case 'ECONNRESET':
    case 'EPIPE':
    case 'UND_ERR_SOCKET':
    case 'HTTP_REFUSED':
      return `${where} — туннель есть, но MCP-демон на ноутбуке не запущен (pwm serve-mcp)`
    default:
      return `${where} — ошибка ${code}`
  }
}

// Сетевая причина от undici живёт в err.cause, иначе видно бесполезное «ERROR».
export function errorCode(err) {
  if (err.name === 'AbortError') return 'PROBE_TIMEOUT'
  const raw = err.cause?.code || err.cause?.cause?.code || err.code || 'ERROR'
  return raw === 'ECONNREFUSED' ? 'HTTP_REFUSED' : raw
}

export function tcpCheck(opts) {
  const started = process.hrtime.bigint()
  return new Promise((resolve) => {
    let settled = false
    const done = (result) => {
      if (settled) return
      settled = true
      const ms = Number(process.hrtime.bigint() - started) / 1e6
      resolve({ ...result, ms: Math.round(ms * 10) / 10 })
    }
    const socket = net.connect({ host: opts.host, port: opts.port })
    const timer = setTimeout(() => {
      socket.destroy()
      done({ ok: false, code: 'PROBE_TIMEOUT', reason: explain('PROBE_TIMEOUT', opts) })
    }, opts.timeout)
    socket.once('connect', () => {
      clearTimeout(timer)
      socket.end()
      done({ ok: true })
    })
    socket.once('error', (err) => {
      clearTimeout(timer)
      done({ ok: false, code: err.code || 'ERROR', reason: explain(err.code || 'ERROR', opts) })
    })
  })
}

// Streamable HTTP отдаёт либо JSON, либо SSE-поток с строкой `data:`.
export function readPayload(text) {
  if (!text) return null
  const line = text.split('\n').find((l) => l.startsWith('data:'))
  return JSON.parse((line ?? text).replace(/^data:\s*/, ''))
}

async function rpc(opts, body, sessionId) {
  const url = `http://${opts.host}:${opts.port}${opts.path}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeout)
  try {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    }
    if (sessionId) headers['mcp-session-id'] = sessionId
    const res = await fetch(url, { method: 'POST', signal: controller.signal, headers, body: JSON.stringify(body) })
    const text = await res.text()
    return { ok: res.ok, status: res.status, session: res.headers.get('mcp-session-id') ?? sessionId, payload: readPayload(text) }
  } finally {
    clearTimeout(timer)
  }
}

export async function handshake(opts) {
  try {
    const init = await rpc(opts, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'laptop-bridge-probe', version: '2' } },
    })
    const server = init.payload?.result?.serverInfo
    if (!init.ok || !server) return { ok: false, code: 'NO_SERVER_INFO', reason: explain('NO_SERVER_INFO', opts) }
    await rpc(opts, { jsonrpc: '2.0', method: 'notifications/initialized' }, init.session)
    return {
      ok: true,
      session: init.session,
      server: `${server.name} ${server.version}`,
      protocol: init.payload?.result?.protocolVersion,
    }
  } catch (err) {
    const code = errorCode(err)
    return { ok: false, code, reason: explain(code, opts) }
  }
}

// Возвращает сами описания инструментов: по ним считается цена схемы тем же
// способом, что и в `token-report --schema` (JSON-длина / 4).
export async function listTools(opts, session) {
  const { payload } = await rpc(opts, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, session)
  return payload?.result?.tools ?? []
}

// Цена схемы инструментов в токенах: та же оценка, что у token-report.
export function schemaCost(tools) {
  const chars = tools.reduce((sum, tool) => sum + JSON.stringify(tool).length, 0)
  return { tools: tools.length, chars, tokens: Math.round(chars / 4) }
}
export async function callTool(opts, session, name, args = {}) {
  const { payload } = await rpc(opts, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }, session)
  if (payload?.error) return { ok: false, error: payload.error.message }
  const content = payload?.result?.content ?? []
  const text = content.filter((c) => c.type === 'text').map((c) => c.text).join('\n')
  return { ok: !payload?.result?.isError, text }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('node infra/laptop-bridge/probe.mjs [--json] [--initialize|--tools] [--call NAME [--args JSON]] [--host H] [--port P] [--timeout MS]')
    return 0
  }
  const tcp = await tcpCheck(opts)
  const result = { target: `${opts.host}:${opts.port}`, tcp }
  let ok = tcp.ok

  if (tcp.ok && (opts.initialize || opts.tools || opts.call)) {
    const hs = await handshake(opts)
    result.mcp = hs
    ok = hs.ok
    if (hs.ok && (opts.tools || opts.call)) {
      const tools = await listTools(opts, hs.session)
      result.toolCount = tools.length
      result.schema = schemaCost(tools)
      if (opts.tools) {
        result.tools = tools.map((t) => t.name)
        ok = result.tools.length > 0
      }
    }
    if (hs.ok && opts.call) {
      result.call = await callTool(opts, hs.session, opts.call, opts.args ? JSON.parse(opts.args) : {})
      ok = result.call.ok
    }
  }

  if (opts.json) {
    console.log(JSON.stringify({ ok, ...result }, null, 2))
  } else if (ok) {
    console.log(`ok: мост отвечает (${result.target}, ${tcp.ms} мс)`)
    if (result.mcp) console.log(`mcp: ${result.mcp.server}, протокол ${result.mcp.protocol}`)
    if (result.tools) console.log(`инструментов: ${result.tools.length} — ${result.tools.join(', ')}`)
    if (result.schema) {
      console.log(`цена схемы: ~${(result.schema.tokens / 1000).toFixed(1)}k токенов (${result.schema.chars} символов, оценка JSON/4)`)
    }
    if (result.call) console.log(`вызов ${opts.call}: ${result.call.text.slice(0, 800)}`)
  } else if (result.call && !result.call.ok) {
    console.error(`вызов ${opts.call} не удался: ${result.call.error ?? result.call.text}`)
  } else {
    console.error(`мост недоступен: ${tcp.ok ? result.mcp?.reason : tcp.reason}`)
  }
  return ok ? 0 : 1
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`ошибка probe: ${err.message}`)
    process.exit(2)
  })
}
