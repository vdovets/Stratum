#!/usr/bin/env node
// Probe the laptop bridge from inside the dsh container.
//
// Acceptance #1 and #3 of the bridge session: a working tunnel answers, and a
// powered-off laptop gives a clear refusal instead of a hang. Therefore every
// wait here is bounded and the failure text names the cause.
//
// Usage:
//   node infra/laptop-bridge/probe.mjs            # tcp check + timing
//   node infra/laptop-bridge/probe.mjs --json     # machine-readable
//   node infra/laptop-bridge/probe.mjs --initialize
//     # additionally speak MCP over streamable HTTP: initialize and list tools
//   node infra/laptop-bridge/probe.mjs --port 8410 --host 172.20.0.1 --timeout 3000

import net from 'node:net'

const DEFAULTS = { host: '172.20.0.1', port: 8410, timeout: 3000, path: '/mcp' }

export function parseArgs(argv) {
  const out = { ...DEFAULTS, json: false, initialize: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--initialize') out.initialize = true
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

async function initialize(opts) {
  const url = `http://${opts.host}:${opts.port}${opts.path}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeout)
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'laptop-bridge-probe', version: '1' } },
      }),
    })
    const text = await res.text()
    const line = text.split('\n').find((l) => l.startsWith('data:')) ?? text
    const payload = JSON.parse(line.replace(/^data:\s*/, ''))
    const server = payload?.result?.serverInfo
    return {
      ok: res.ok,
      status: res.status,
      server: server ? `${server.name} ${server.version}` : 'unknown',
      protocol: payload?.result?.protocolVersion,
    }
  } catch (err) {
    // undici прячет сетевую причину в err.cause: без этого пользователь увидит
    // бесполезное «ошибка ERROR» вместо «демон не запущен».
    const cause = err.cause?.code || err.cause?.cause?.code
    const raw = cause || err.code || 'ERROR'
    const code = err.name === 'AbortError'
      ? 'PROBE_TIMEOUT'
      : (raw === 'ECONNREFUSED' ? 'HTTP_REFUSED' : raw)
    return { ok: false, code, reason: explain(code, opts) }
  } finally {
    clearTimeout(timer)
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('node infra/laptop-bridge/probe.mjs [--json] [--initialize] [--host H] [--port P] [--timeout MS]')
    return 0
  }
  const tcp = await tcpCheck(opts)
  const result = { target: `${opts.host}:${opts.port}`, tcp }
  if (tcp.ok && opts.initialize) result.mcp = await initialize(opts)
  const ok = tcp.ok && (!opts.initialize || result.mcp?.ok)

  if (opts.json) {
    console.log(JSON.stringify({ ok, ...result }, null, 2))
  } else if (ok) {
    console.log(`ok: мост отвечает (${result.target}, ${tcp.ms} мс)`)
    if (result.mcp) console.log(`mcp: ${result.mcp.server}, протокол ${result.mcp.protocol}`)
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
