/**
 * Stratum API v1 approval contract (fail-closed, owner-gated).
 * A write request first creates a pending approval; only an explicit owner decision
 * (CLI `scripts/api-approval.mjs --allow <id>` / `--reject <id>`) changes it to
 * `allowed-once` or `rejected`. A write route must consume a matching, unexpired,
 * unused approval BEFORE performing the write. Corrupt storage denies everything.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'

export const APPROVAL_FILE = 'var/state/api-approvals.json'
export const APPROVAL_TTL_MS = 15 * 60 * 1000
const MAX_ITEMS = 200

function fileOf(root) { return join(root, APPROVAL_FILE) }

function safeApproval(a, now = Date.now()) {
  return {
    id: a.id,
    action: a.action,
    status: a.status,
    createdAt: a.createdAt,
    expiresAt: a.expiresAt,
    expired: now > a.expiresAt,
    decidedAt: a.decidedAt || null,
    consumedAt: a.consumedAt || null,
  }
}

function readStore(root) {
  const file = fileOf(root)
  if (!existsSync(file)) return { ok: true, items: [] }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (!raw || raw.version !== 1 || !Array.isArray(raw.items)) return { ok: false, error: 'store-corrupt' }
    return { ok: true, items: raw.items }
  } catch {
    return { ok: false, error: 'store-corrupt' }
  }
}

function writeStore(root, items) {
  const file = fileOf(root)
  const prune = items.filter((a, i) => i >= items.length - MAX_ITEMS || (a.status === 'pending' || a.status === 'allowed-once'))
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid
  writeFileSync(tmp, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), items: prune }, null, 2) + '\n')
  renameSync(tmp, file)
}

function validAction(action) { return typeof action === 'string' && action.length > 0 && action.length <= 200 && !/[\u0000-\u001f]/.test(action) }

export function createApproval(root, { action, reason, now = Date.now(), ttlMs = APPROVAL_TTL_MS } = {}) {
  if (!validAction(action)) return { ok: false, error: 'bad-action' }
  if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 500) return { ok: false, error: 'bad-reason' }
  const store = readStore(root)
  if (!store.ok) return store
  const item = {
    id: 'apr-' + randomBytes(8).toString('hex'),
    action,
    reason: reason.trim(),
    status: 'pending',
    createdAt: now,
    expiresAt: now + Math.max(1000, Math.min(24 * 60 * 60 * 1000, Number(ttlMs) || APPROVAL_TTL_MS)),
    decidedAt: null,
    decidedBy: null,
    note: null,
    consumedAt: null,
    consumedBy: null,
  }
  store.items.push(item)
  try { writeStore(root, store.items) } catch { return { ok: false, error: 'store-write-failed' } }
  return { ok: true, approval: safeApproval(item, now) }
}

export function decideApproval(root, id, decision, { now = Date.now(), note = '', by = 'owner-cli' } = {}) {
  if (decision !== 'allow' && decision !== 'reject') return { ok: false, error: 'bad-decision' }
  if (typeof id !== 'string' || !/^apr-[a-f0-9]+$/.test(id)) return { ok: false, error: 'bad-id' }
  const store = readStore(root)
  if (!store.ok) return store
  const item = store.items.find((a) => a.id === id)
  if (!item) return { ok: false, error: 'not-found' }
  if (item.status !== 'pending') return { ok: false, error: 'not-pending', status: item.status }
  if (now > item.expiresAt) return { ok: false, error: 'expired' }
  item.status = decision === 'allow' ? 'allowed-once' : 'rejected'
  item.decidedAt = now
  item.decidedBy = (typeof by === 'string' && by.trim() ? by.trim() : 'owner-cli').slice(0, 40)
  item.note = typeof note === 'string' ? note.slice(0, 500) : null
  try { writeStore(root, store.items) } catch { return { ok: false, error: 'store-write-failed' } }
  return { ok: true, approval: safeApproval(item, now) }
}

export function consumeApproval(root, id, action, { now = Date.now(), by = 'api' } = {}) {
  if (typeof id !== 'string' || !/^apr-[a-f0-9]+$/.test(id)) return { ok: false, error: 'bad-id' }
  if (!validAction(action)) return { ok: false, error: 'bad-action' }
  const store = readStore(root)
  if (!store.ok) return store
  const item = store.items.find((a) => a.id === id)
  if (!item) return { ok: false, error: 'not-found' }
  if (item.status !== 'allowed-once') return { ok: false, error: item.status === 'pending' ? 'not-approved' : item.status === 'rejected' ? 'rejected' : 'already-used' }
  if (now > item.expiresAt) return { ok: false, error: 'expired' }
  if (item.action !== action) return { ok: false, error: 'action-mismatch' }
  item.status = 'consumed'
  item.consumedAt = now
  item.consumedBy = String(by).slice(0, 80)
  try { writeStore(root, store.items) } catch { return { ok: false, error: 'store-write-failed' } }
  return { ok: true, approval: safeApproval(item, now) }
}

export function pendingApprovals(root, { now = Date.now() } = {}) {
  const store = readStore(root)
  if (!store.ok) return store
  return {
    ok: true,
    items: store.items
      .filter((a) => a && a.status === 'pending')
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((a) => ({ ...safeApproval(a, now), reason: typeof a.reason === 'string' ? a.reason : '' })),
  }
}

export function listApprovals(root, { now = Date.now() } = {}) {
  const store = readStore(root)
  if (!store.ok) return store
  return {
    ok: true,
    items: store.items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((a) => safeApproval(a, now)),
  }
}
