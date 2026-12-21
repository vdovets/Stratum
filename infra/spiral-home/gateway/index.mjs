#!/usr/bin/env node
// MCP-шлюз Spiral UI: один MCP-сервер с 4 мета-инструментами вместо десятков
// схем Yandex 360 / Plane / search. Схемы всех серверов остаются на шлюзе и
// загружаются по требованию (mcp_tools → mcp_call). Наружу (агенту) отдаём
// mcp_servers, mcp_tools, mcp_call, mcp_status — начало запроса стабильно, кэш живёт.
// Взято из infra/laptop-proxy (тот же streamable HTTP + JSON-RPC, session-id).
//
// Конфиг: --config <path> или SPIRAL_MCP_CONFIG; JSON:
// { "port": 8413, "host": "127.0.0.1", "servers": { "plane": { "url": "http://.../mcp", "headers": { "authorization": "Bearer ${PLANE_TOKEN}" } } } }
// Значения headers могут ссылаться на env: ${VAR} (секреты не храним в файле).
import http from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

const PROTOCOL = '2025-06-18'
const DEFAULTS = { port: 8413, host: '127.0.0.1', timeout: 8000, callTimeout: 180000, cacheMs: 60000 }

export const TOOLS = [
  {
    name: 'mcp_servers',
    description: 'MCP-серверы шлюза: имя, статус, число инструментов, задержка.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'mcp_tools',
    description: 'Каталог инструментов: server и/или query; строки «server/tool — зачем».',
    inputSchema: {
      type: 'object',
      properties: { server: { type: 'string' }, query: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'mcp_call',
    description: 'Вызвать инструмент MCP-сервера: server, tool, arguments.',
    inputSchema: {
      type: 'object',
      properties: { server: { type: 'string' }, tool: { type: 'string' }, arguments: { type: 'object' } },
      required: ['server', 'tool'],
      additionalProperties: false,
    },
  },
]

export function parseArgs(argv) {
  const out = { ...DEFAULTS, config: process.env.SPIRAL_MCP_CONFIG || '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--help' || a === '-h') out.help = true
    else if (a.startsWith('--')) {
      const key = a.slice(2); const value = argv[i + 1]
      if (value === undefined) throw new Error(`missing value for ${a}`)
      out[key] = ['port', 'timeout', 'callTimeout'].includes(key) ? Number(value) : value
      i += 1
    } else throw new Error(`unexpected argument: ${a}`)
  }
  return out
}

export function parsePayload(text) {
  if (!text) return null
  const lines = text.split('\n').filter((l) => l.startsWith('data:'))
  const candidates = lines.length ? lines.map((l) => l.replace(/^data:\s*/, '')) : [text]
  let last = null
  for (const c of candidates) {
    try { const p = JSON.parse(c); if (p && (p.result !== undefined || p.error !== undefined)) last = p; else if (!last) last = p } catch { /* мусор */ }
  }
  return last
}

export function oneLine(description) {
  const text = String(description || '').replace(/\s+/g, ' ').trim()
  if (!text) return 'без описания'
  const cut = text.split(/(?<=[.!?])\s/)[0]
  return cut.length > 140 ? cut.slice(0, 137) + '…' : cut
}

function expand(value) {
  return String(value).replace(/\$\{([A-Z0-9_]+)\}/g, (m, name) => process.env[name] || '')
}

export function loadConfig(path) {
  if (!path || !existsSync(path)) return { servers: {} }
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const servers = {}
  for (const [name, s] of Object.entries(raw.servers || {})) {
    const headers = {}
    for (const [k, v] of Object.entries(s.headers || {})) headers[k] = expand(v)
    const env = Object.fromEntries(Object.entries(s.env || {}).map(([k, v]) => [k, expand(v)]))
    servers[name] = { url: s.url, headers, command: s.command, args: s.args || [], env, timeout: s.timeout || DEFAULTS.timeout, callTimeout: s.callTimeout || DEFAULTS.callTimeout }
  }
  return { ...raw, servers }
}

export function makeUpstream({ url, headers = {}, timeout = DEFAULTS.timeout, callTimeout = DEFAULTS.callTimeout }) {
  let session = null
  async function rpc(body, limit = timeout) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), limit)
    try {
      const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }
      if (session) h['mcp-session-id'] = session
      const res = await fetch(url, { method: 'POST', signal: controller.signal, headers: h, body: JSON.stringify(body) })
      const header = res.headers.get('mcp-session-id'); if (header) session = header
      const text = await res.text()
      if ((res.status === 404 || res.status === 410) && session) { session = null; return { ok: false, status: res.status, payload: null, retry: true } }
      return { ok: res.ok, status: res.status, payload: parsePayload(text) }
    } catch (err) {
      const code = err.name === 'AbortError' ? 'TIMEOUT' : err.cause?.code || err.code || 'ERROR'
      return { ok: false, status: 0, payload: null, code }
    } finally { clearTimeout(timer) }
  }
  return {
    timeout, callTimeout,
    async ensureSession() {
      if (session) return { ok: true }
      const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'spiral-home-mcp-gateway', version: '0.1.0' } } })
      if (!init.ok) return init
      await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })
      return { ok: true }
    },
    rpc, reset() { session = null },
  }
}

export function explain(server, answer) {
  if (answer.code === 'ECONNREFUSED') return `${server}: сервер недоступен (connection refused)`
  if (answer.code === 'TIMEOUT') return `${server}: не ответил вовремя`
  if (answer.code === 'ENOTFOUND' || answer.code === 'EHOSTUNREACH') return `${server}: адрес недоступен`
  return `${server}: ошибка (HTTP ${answer.status || '—'})`
}

export function toolList() {
  return { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) }
}
const refuse = (id, message, code = -32603) => ({ jsonrpc: '2.0', id, error: { code, message } })
const text = (id, value) => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: value }] } })

export function makeStdioUpstream({ command, args = [], env = {}, timeout = DEFAULTS.timeout, callTimeout = DEFAULTS.callTimeout }) {
  async function rpc(body, limit = timeout) {
    return new Promise((resolve) => {
      let child; let done = false
      const finish = (res) => { if (done) return; done = true; clearTimeout(timer); try { child && child.kill('SIGKILL') } catch {} ; resolve(res) }
      try { child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }) }
      catch (err) { resolve({ ok: false, status: 0, payload: null, code: err.code || 'ERROR' }); return }
      const timer = setTimeout(() => finish({ ok: false, status: 0, payload: null, code: 'TIMEOUT' }), limit)
      let out = ''
      const targetId = body.id
      child.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8')
        let idx
        while ((idx = out.indexOf('\n')) >= 0) {
          const line = out.slice(0, idx).trim(); out = out.slice(idx + 1)
          if (!line) continue
          let msg; try { msg = JSON.parse(line) } catch { continue }
          if (msg && targetId !== undefined && msg.id === targetId && (msg.result !== undefined || msg.error !== undefined)) finish({ ok: true, status: 200, payload: msg })
        }
      })
      child.stderr.on('data', () => {})
      child.on('error', (err) => finish({ ok: false, status: 0, payload: null, code: err.code || 'ERROR' }))
      child.on('exit', () => { if (!done) finish({ ok: false, status: 0, payload: null, code: 'ERROR' }) })
      const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'spiral-home-mcp-gateway', version: '0.1.0' } } }
      const lines = [init, { jsonrpc: '2.0', method: 'notifications/initialized' }, body].map((x) => JSON.stringify(x)).join('\n') + '\n'
      try { child.stdin.write(lines) } catch {}
    })
  }
  return { timeout, callTimeout, async ensureSession() { return { ok: true } }, rpc, reset() {} }
}

export function makeGateway(servers = {}, opts = {}) {
  const cache = new Map()
  const managed = new Set(Object.keys(servers))
  const disabled = new Set(Array.isArray(opts.disabled) ? opts.disabled.filter((n) => managed.has(n)) : [])
  const getServer = (name) => servers[name]
  const up = (name) => {
    if (!up._u) up._u = {}
    if (!up._u[name]) up._u[name] = servers[name].command ? makeStdioUpstream(servers[name]) : makeUpstream(servers[name])
    return up._u[name]
  }
  async function listTools(name, force = false) {
    const s = servers[name]
    if (!s) return { ok: false, error: `неизвестный сервер ${name}` }
    const now = Date.now(); const c = cache.get(name)
    if (!force && c && now - c.at < (opts.cacheMs || DEFAULTS.cacheMs)) return c.val
    const u = up(name)
    let ans = await u.rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    if (!ans.ok && ans.retry) { const ok = await u.ensureSession(); if (ok.ok) ans = await u.rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) }
    const val = ans.ok && !ans.payload?.error ? { ok: true, tools: ans.payload?.result?.tools || [] } : { ok: false, error: explain(name, ans) }
    if (val.ok) cache.set(name, { at: now, val })
    return val
  }
  return {
    servers,
    listManaged() { return [...managed].map((name) => ({ name, enabled: !disabled.has(name) })) },
    setEnabled(name, enabled) {
      if (!managed.has(name)) return { ok: false, error: 'unknown-server', message: `неизвестный сервер ${name}` }
      if (typeof enabled !== 'boolean') return { ok: false, error: 'bad-enabled', message: 'enabled должен быть boolean' }
      if (enabled) disabled.delete(name); else disabled.add(name)
      return { ok: true, server: name, enabled }
    },
    async status(force = true) {
      const out = []
      for (const name of Object.keys(servers)) {
        if (disabled.has(name)) { out.push(`${name}: выключен (управляемый сервер шлюза)`); continue }
        const t0 = Date.now(); const r = await listTools(name, force); const ms = Date.now() - t0
        out.push(`${name}: ${r.ok ? 'ok, инструментов ' + r.tools.length : r.error} (${ms} мс)`)
      }
      return out.length ? out.join('\n') : 'серверы не настроены (пусто)'
    },
    async handle(request) {
      const name = request.params?.name; const args = request.params?.arguments ?? {}
      if (!TOOLS.some((t) => t.name === name)) return refuse(request.id, `unknown tool: ${name}`, -32601)
      if (name === 'mcp_servers') return text(request.id, await this.status())
      if (name === 'mcp_tools') {
        const q = String(args.query || '').toLowerCase().trim()
        const names = args.server ? [String(args.server)] : Object.keys(servers)
        const lines = []
        for (const sname of names) {
          if (disabled.has(sname)) { lines.push(`${sname}: выключен (управляемый сервер шлюза)`); continue }
          const r = await listTools(sname)
          if (!r.ok) { lines.push(r.error); continue }
          for (const t of r.tools) {
            if (q && !(String(t.name).toLowerCase().includes(q) || String(t.description || '').toLowerCase().includes(q))) continue
            lines.push(`${sname}/${t.name} — ${oneLine(t.description)}`)
          }
        }
        return text(request.id, lines.join('\n') || 'ничего не найдено')
      }
      // mcp_call
      const sname = String(args.server || ''); const tool = String(args.tool || '')
      if (!sname || !getServer(sname)) return refuse(request.id, `mcp_call: неизвестный сервер ${sname || '(пусто)'}`, -32602)
      if (disabled.has(sname)) return refuse(request.id, `mcp_call: сервер ${sname} выключен тумблером шлюза`, -32000)
      if (!tool) return refuse(request.id, 'mcp_call требует поле tool', -32602)
      const u = up(sname)
      const ready = await u.ensureSession(); if (!ready.ok) { u.reset(); return refuse(request.id, explain(sname, ready), -32000) }
      const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: tool, arguments: args.arguments ?? {} } }
      let answer = await u.rpc(call, u.callTimeout)
      if (!answer.ok && answer.retry) { const again = await u.ensureSession(); if (again.ok) answer = await u.rpc(call, u.callTimeout) }
      if (!answer.ok) return refuse(request.id, explain(sname, answer), -32000)
      if (answer.payload?.error) return refuse(request.id, answer.payload.error.message || 'upstream error', answer.payload.error.code ?? -32603)
      const result = answer.payload?.result ?? { content: [] }
      return { jsonrpc: '2.0', id: request.id, result }
    },
  }
}

export function createServer(gateway) {
  const send = (res, status, body) => { const out = JSON.stringify(body); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(out) }); res.end(out) }
  return http.createServer(async (req, res) => {
    const pathname = (() => { try { return new URL(req.url, 'http://localhost').pathname } catch { return '' } })()
    if (pathname === '/admin/servers') {
      if (req.method === 'GET') { send(res, 200, { ok: true, servers: gateway.listManaged ? gateway.listManaged() : [] }); return }
      if (req.method === 'POST') {
        const chunks = []; for await (const ch of req) chunks.push(ch)
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { send(res, 400, { ok: false, error: 'bad-json', message: 'тело не JSON' }); return }
        const r = gateway.setEnabled ? gateway.setEnabled(String(body.server || ''), body.enabled) : { ok: false, error: 'unsupported', message: 'тумблеры недоступны' }
        if (!r.ok) send(res, 400, r); else send(res, 200, r)
        return
      }
      send(res, 405, { ok: false, error: 'method-not-allowed' }); return
    }
    if (pathname !== '/mcp' && pathname !== '/') { send(res, 404, { ok: false, error: 'not-found' }); return }
    if (req.method !== 'POST') { res.writeHead(405, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'only POST' })); return }
    const chunks = []; for await (const ch of req) chunks.push(ch)
    let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'bad json' })); return }
    let reply
    if (body.method === 'initialize') reply = { jsonrpc: '2.0', id: body.id, result: { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'spiral-home-mcp-gateway', version: '0.1.0' } } }
    else if (body.method === 'notifications/initialized') { res.writeHead(202).end(); return }
    else if (body.method === 'tools/list') reply = { jsonrpc: '2.0', id: body.id, result: toolList() }
    else if (body.method === 'tools/call') reply = await gateway.handle(body)
    else reply = refuse(body.id, `method not allowed: ${body.method}`, -32601)
    const out = JSON.stringify(reply); res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(out) }); res.end(out)
  })
}

const invokedDirectly = process.argv[1] && import.meta.url === `file://${process.argv[1]}`
if (invokedDirectly) {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) { console.log('usage: node gateway/index.mjs [--config path] [--port 8413] [--host 127.0.0.1]'); process.exit(0) }
  const cfg = loadConfig(opts.config)
  const gateway = makeGateway(cfg.servers || {})
  createServer(gateway).listen(opts.port || cfg.port || DEFAULTS.port, opts.host || cfg.host || DEFAULTS.host, () => {
    console.log(`spiral mcp gateway: http://${opts.host || cfg.host || DEFAULTS.host}:${opts.port || cfg.port || DEFAULTS.port}/mcp (3 инструмента, серверов: ${Object.keys(cfg.servers || {}).length})`)
  })
}
