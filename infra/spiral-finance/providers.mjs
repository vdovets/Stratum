/**
 * @file infra/spiral-finance/providers.mjs
 * @role Read-only provider adapters: official balance/credits where an API
 *       key is available. Secrets stay on the host and never enter snapshots.
 * @exports readSecretValue, fetchDeepSeekBalance, fetchOpenRouterCredits
 * @invariants No key/secret in return values or errors; missing key -> null.
 */
import { existsSync, readFileSync } from 'node:fs'

export function readSecretValue(file, name) {
  if (!file || !name || !existsSync(file)) return ''
  try {
    const text = readFileSync(file, 'utf8')
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
      if (m && m[1] === name) return m[2].replace(/^["']|["']$/g, '')
    }
  } catch {}
  return ''
}

function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms)
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}

export async function fetchDeepSeekBalance({ key, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (!key) return null
  const res = await fetchImpl('https://api.deepseek.com/user/balance', {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    signal: timeoutSignal(timeoutMs),
  })
  if (!res.ok) throw new Error(`deepseek balance http ${res.status}`)
  const body = await res.json()
  const infos = Array.isArray(body?.balance_infos) ? body.balance_infos : []
  return {
    provider: 'deepseek-official',
    available: Boolean(body?.is_available),
    balances: infos.map((row) => ({
      currency: String(row.currency || ''),
      total: String(row.total_balance ?? ''),
      granted: String(row.granted_balance ?? ''),
      toppedUp: String(row.topped_up_balance ?? ''),
    })),
  }
}

export async function fetchOpenRouterCredits({ key, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (!key) return null
  const res = await fetchImpl('https://openrouter.ai/api/v1/credits', {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    signal: timeoutSignal(timeoutMs),
  })
  if (!res.ok) throw new Error(`openrouter credits http ${res.status}`)
  const body = await res.json()
  const data = body?.data || body
  return {
    provider: 'openrouter',
    credits: data?.total_credits == null ? null : Number(data.total_credits),
    usage: data?.total_usage == null ? null : Number(data.total_usage),
    remaining: data?.total_credits == null ? null : Number(data.total_credits) - Number(data.total_usage || 0),
  }
}
