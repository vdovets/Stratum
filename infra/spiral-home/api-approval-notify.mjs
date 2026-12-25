/**
 * Optional Telegram delivery of a pending API v1 approval via the tgbridge /approval bridge.
 * Fire-and-forget: the HTTP response (201 pending) is not blocked; CLI approval keeps working.
 * Fail-closed: bridge unavailable/timeout leaves the approval pending, never auto-allows.
 */
import { decideApproval } from './api-approval.mjs'

export const DEFAULT_BRIDGE_APPROVAL_URL = 'http://tgbridge:8098/approval'

/** Card payload for the existing tgbridge approval flow (no session binding → Alerts topic). */
export function telegramApprovalPayload(approval) {
  const action = String(approval?.action || '').slice(0, 200)
  const reason = String(approval?.reason || '').slice(0, 300)
  return {
    toolName: 'api-v1-approval',
    reason: `API v1 запись: ${action} — ${reason}`.slice(0, 500),
  }
}

/** Ask the bridge and, if the owner answered, apply the decision to the approval store. */
export async function resolveTelegramApproval({
  root,
  approval,
  endpoint = process.env.STRATUM_APPROVAL_URL || DEFAULT_BRIDGE_APPROVAL_URL,
  fetchImpl = fetch,
  timeoutMs = 15 * 60 * 1000,
  now = () => Date.now(),
} = {}) {
  if (!approval || typeof approval.id !== 'string' || approval.id === '') return { ok: false, error: 'bad-approval' }
  if (typeof fetchImpl !== 'function') return { ok: false, error: 'no-fetch' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 15 * 60 * 1000))
  if (typeof timer.unref === 'function') timer.unref()
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(telegramApprovalPayload(approval)),
      signal: controller.signal,
    })
    if (!res || res.ok !== true) return { ok: false, error: 'bridge-http-' + String(res?.status || 'error') }
    const body = await res.json().catch(() => ({}))
    const outcome = body?.outcome
    if (outcome !== 'allowed-once' && outcome !== 'rejected') return { ok: false, error: 'unavailable' }
    const decision = outcome === 'allowed-once' ? 'allow' : 'reject'
    const decided = decideApproval(root, approval.id, decision, { now: now(), note: 'telegram', by: 'owner-telegram' })
    if (!decided.ok) return { ok: false, error: decided.error || 'decide-failed' }
    return { ok: true, outcome, approval: decided.approval }
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) }
  } finally {
    clearTimeout(timer)
  }
}

/** Fire-and-forget entry for approvalHandlers: never throws and never blocks the response. */
export function notifyTelegramApproval(options) {
  return Promise.resolve()
    .then(() => resolveTelegramApproval(options))
    .catch(() => ({ ok: false, error: 'notify-failed' }))
}
