/**
 * Прокси к административным маршрутам MCP-шлюза (тумблеры управляемых серверов).
 * Только внутренний HTTP шлюза; секретов не читает и не отдаёт. При недоступности
 * шлюза возвращает понятную ошибку, не бросает исключение в маршрут Spiral UI.
 */
const DEFAULT_BASE = 'http://spiral-gateway:8413'
const SERVER_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i

export function gatewayAdminBase(config = {}) {
  const explicit = process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL || config.gatewayAdminUrl || ''
  if (explicit) return String(explicit).replace(/\/+$/, '')
  const mcp = process.env.SPIRAL_MCP_GATEWAY_URL || ''
  if (mcp) return String(mcp).replace(/\/mcp\/?$/, '').replace(/\/+$/, '')
  return DEFAULT_BASE
}

function withTimeout(fetchImpl, ms) {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? { signal: AbortSignal.timeout(ms) }
    : {}
}

export async function listMcpServers({ base, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const root = String(base || gatewayAdminBase()).replace(/\/+$/, '')
  try {
    const res = await fetchImpl(`${root}/admin/servers`, { ...withTimeout(fetchImpl, timeoutMs), headers: { accept: 'application/json' } })
    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload || payload.ok !== true || !Array.isArray(payload.servers)) {
      return { status: 502, body: { ok: false, error: 'gateway-response', message: 'MCP-шлюз ответил некорректно', servers: [] } }
    }
    const servers = payload.servers
      .filter((row) => row && typeof row.name === 'string' && SERVER_RE.test(row.name))
      .map((row) => ({ name: row.name, enabled: row.enabled !== false }))
    return { status: 200, body: { ok: true, servers } }
  } catch {
    return { status: 503, body: { ok: false, error: 'gateway-unavailable', message: 'MCP-шлюз недоступен', servers: [] } }
  }
}

export async function toggleMcpServer({ base, server, enabled, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const name = typeof server === 'string' ? server.trim() : ''
  if (!name || !SERVER_RE.test(name)) return { status: 400, body: { ok: false, error: 'bad-server', message: 'нужно имя сервера шлюза' } }
  if (typeof enabled !== 'boolean') return { status: 400, body: { ok: false, error: 'bad-enabled', message: 'enabled должен быть boolean' } }
  const root = String(base || gatewayAdminBase()).replace(/\/+$/, '')
  try {
    const res = await fetchImpl(`${root}/admin/servers`, {
      ...withTimeout(fetchImpl, timeoutMs),
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ server: name, enabled }),
    })
    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload || payload.ok !== true) {
      return { status: res.status === 400 ? 400 : 502, body: { ok: false, error: 'gateway-rejected', message: payload?.message || payload?.error || `MCP-шлюз ответил ${res.status}` } }
    }
    return { status: 200, body: { ok: true, server: String(payload.server || name), enabled: payload.enabled !== false } }
  } catch {
    return { status: 503, body: { ok: false, error: 'gateway-unavailable', message: 'MCP-шлюз недоступен' } }
  }
}
