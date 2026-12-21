#!/usr/bin/env node
/**
 * @file scripts/dsh-gateway-check.mjs
 * @role Проверка живого MCP-шлюза из контейнера (0 ИИ, 0 секретов): initialize +
 *       tools/list (3 мета-инструмента) и, с --admin, список управляемых серверов.
 * @usage node scripts/dsh-gateway-check.mjs [--admin]
 */
const mcp = process.env.SPIRAL_MCP_GATEWAY_URL || 'http://spiral-gateway:8413/mcp'
const admin = (process.env.SPIRAL_MCP_GATEWAY_ADMIN_URL || mcp.replace(/\/mcp\/?$/, '')).replace(/\/+$/, '')

async function rpc(body) {
  const res = await fetch(mcp, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`MCP-шлюз ответил HTTP ${res.status}`)
  const payload = await res.json()
  if (payload.error) throw new Error(payload.error.message || 'ошибка JSON-RPC')
  return payload
}

try {
  const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'dsh-gateway-check', version: '1' } } })
  if (!init.result?.serverInfo?.name) throw new Error('initialize без serverInfo')
  const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  const names = (list.result?.tools || []).map((t) => t.name)
  for (const need of ['mcp_servers', 'mcp_tools', 'mcp_call']) {
    if (!names.includes(need)) throw new Error(`нет мета-инструмента ${need}`)
  }
  let servers = null
  if (process.argv.includes('--admin')) {
    const res = await fetch(`${admin}/admin/servers`, { headers: { accept: 'application/json' } })
    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload || payload.ok !== true || !Array.isArray(payload.servers)) throw new Error('админ-маршрут /admin/servers недоступен')
    servers = payload.servers.map((s) => s.name)
  }
  console.log('gateway-check ok', { tools: names.length, servers: servers ? servers.length : undefined })
} catch (e) {
  console.error('gateway-check ошибка:', e?.message || e)
  process.exit(1)
}
