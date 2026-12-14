/**
 * E2.4.2 action boundary: host class, approval binding, WAL journal and
 * crash-safe recovery. At-most-once is the honest guarantee unless an effect
 * itself supports an idempotency key/verifiable target; never exactly-once.
 */
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, truncateSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'
import { classifyAction } from '../dsh-tags/actions.js'

export function canonical(value) {
  if (value === null) return 'null'
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('non-finite number in binding')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  }
  throw new Error('unsupported value in binding')
}

export function bindingHash(parts) {
  return createHash('sha256').update(canonical(parts)).digest('hex')
}

function appendLine(file, entry, fsync = true) {
  mkdirSync(dirname(file), { recursive: true })
  const fd = openSync(file, 'a')
  try {
    writeSync(fd, JSON.stringify(entry) + '\n')
    if (fsync) fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

function repairTail(file) {
  if (!existsSync(file)) return
  const raw = readFileSync(file, 'utf8')
  if (raw.length === 0 || raw.endsWith('\n')) return
  const cut = raw.lastIndexOf('\n')
  const tail = raw.slice(cut + 1)
  try { JSON.parse(tail) } catch { truncateSync(file, cut + 1) }
}

/** Read the append-only journal. Only a truncated tail is recoverable. */
export function recoverJournal(file) {
  if (!existsSync(file)) return { states: new Map(), records: [] }
  const raw = readFileSync(file, 'utf8')
  const lines = raw.split('\n').filter((line) => line.trim() !== '')
  const records = []
  for (let i = 0; i < lines.length; i++) {
    let entry
    try {
      entry = JSON.parse(lines[i])
    } catch {
      if (i === lines.length - 1) break // a partial last line is a truncated tail
      throw new Error('journal corrupted in the middle')
    }
    records.push(entry)
  }
  const states = new Map()
  const usedApprovals = new Set()
  for (const entry of records) {
    const current = states.get(entry.actionId) ?? 'proposed'
    if (entry.type === 'intent') states.set(entry.actionId, 'intent')
    else if (entry.type === 'started') {
      states.set(entry.actionId, 'started')
      if (entry.approvalKey) usedApprovals.add(entry.approvalKey)
    } else if (entry.type === 'outcome') states.set(entry.actionId, entry.state === 'succeeded' ? 'succeeded' : 'unknown')
    else if (entry.type === 'aborted') states.set(entry.actionId, 'aborted_no_effect')
    else states.set(entry.actionId, current)
  }
  for (const [actionId, state] of states) {
    if (state === 'intent') states.set(actionId, 'aborted_no_effect')
    if (state === 'started') states.set(actionId, 'unknown')
  }
  return { states, records, usedApprovals }
}

/**
 * Serialized action boundary. `now` is injectable for TTL tests; `effect` is
 * supplied per action and is never retried after a started record.
 */
export function createActionBoundary({ adapter, journalFile, moduleId, version = '0.1.0', ttlMs = 5 * 60_000, now = () => Date.now() }) {
  if (!adapter) throw new Error('adapter required')
  if (!journalFile) throw new Error('journalFile required')
  if (typeof moduleId !== 'string' || moduleId.length === 0) throw new Error('moduleId required')
  repairTail(journalFile)
  const recovered = recoverJournal(journalFile)
  const usedApprovals = new Set(recovered.usedApprovals ?? [])
  let queue = Promise.resolve()

  function run(id, options = {}) {
    const job = queue.then(() => execute(id, options))
    queue = job.catch(() => {})
    return job
  }

  async function execute(id, { args = {}, target = null, sessionId = null, declaredClass, approvalKey, idempotencyKey, effect, request = {} } = {}) {
    let meta
    try { meta = classifyAction(id) } catch { return { allowed: false, state: 'rejected', reason: 'unknown-action' } }
    if (declaredClass !== undefined && declaredClass !== meta.class) {
      return { allowed: false, state: 'rejected', reason: 'class-mismatch', class: meta.class, declaredClass }
    }
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '')) return { allowed: false, state: 'rejected', reason: 'bad-idempotency-key', class: meta.class }
    if (approvalKey !== undefined && (typeof approvalKey !== 'string' || approvalKey.trim() === '')) return { allowed: false, state: 'rejected', reason: 'bad-approval-key', class: meta.class }
    const safeArgs = structuredClone(args)
    const safeTarget = target !== null && typeof target === 'object' ? structuredClone(target) : target
    const idempotencyHash = idempotencyKey ? bindingHash({ module: moduleId, version, sessionId, action: id, class: meta.class, target: safeTarget, args: safeArgs }) : undefined
    const fresh = recoverJournal(journalFile)
    if (idempotencyKey) {
      const prior = fresh.records.filter((entry) => entry.idempotencyKey === idempotencyKey)
      const last = prior.at(-1)
      if (last) {
        if (last.idempotencyHash !== idempotencyHash) return { allowed: false, state: 'rejected', reason: 'idempotency-key-mismatch', class: meta.class, actionId: last.actionId }
        if (last.type === 'outcome' && last.state === 'succeeded') return { allowed: true, state: 'succeeded', replayed: true, actionId: last.actionId, class: meta.class }
        return { allowed: false, state: 'duplicate', reason: 'idempotency-key-already-seen', actionId: last.actionId, class: meta.class }
      }
    }
    if (approvalKey && fresh.usedApprovals?.has(approvalKey)) {
      return { allowed: false, state: 'rejected', reason: 'approval-already-used', class: meta.class }
    }
    const actionId = randomBytes(12).toString('hex')
    const nonce = randomBytes(12).toString('hex')
    const expiresAt = now() + ttlMs
    const binding = bindingHash({
      module: moduleId, version, sessionId, action: id, class: meta.class,
      target: safeTarget, args: safeArgs, nonce, expiresAt,
    })
    let approvalOutcome
    if (meta.requiresApproval) {
      try {
        approvalOutcome = await adapter.approvals.ask({
          ...request, title: meta.title, tool: id,
          bindingHash: binding, nonce, expiresAt,
        })
      } catch {
        approvalOutcome = 'unavailable'
      }
      if (approvalOutcome !== 'allowed-once') {
        return { allowed: false, state: 'rejected', reason: 'approval-denied', approval: approvalOutcome ?? 'unavailable', class: meta.class }
      }
    }
    if (now() > expiresAt) return { allowed: false, state: 'rejected', reason: 'approval-expired', class: meta.class }
    const base = { actionId, module: moduleId, version, sessionId, class: meta.class, bindingHash: binding, nonce, expiresAt, approvalKey, idempotencyKey, idempotencyHash }
    const record = (entry) => { appendLine(journalFile, entry); recovered.records.push(entry) }
    try {
      record({ ...base, type: 'intent', at: now() })
    } catch {
      return { allowed: false, state: 'rejected', reason: 'journal-failed', class: meta.class }
    }
    try {
      record({ ...base, type: 'started', at: now() })
    } catch {
      try { record({ ...base, type: 'aborted', at: now() }) } catch {}
      return { allowed: false, state: 'rejected', reason: 'journal-failed', class: meta.class }
    }
    if (approvalKey) usedApprovals.add(approvalKey)
    let result
    let state = 'succeeded'
    try {
      result = effect ? await effect({ id, actionId, idempotencyKey, bindingHash: binding, args: safeArgs, target: safeTarget }) : undefined
    } catch (error) {
      state = 'unknown'
      result = { error: String(error?.message ?? error) }
    }
    try {
      record({ ...base, type: 'outcome', state, at: now(), ...(state === 'unknown' ? { error: result?.error } : {}) })
    } catch {
      state = 'unknown'
    }
    return state === 'succeeded'
      ? { allowed: true, state, actionId, class: meta.class, bindingHash: binding, result }
      : { allowed: false, state: 'unknown', actionId, class: meta.class, bindingHash: binding, result }
  }
  return { run, recover: () => recoverJournal(journalFile), usedApprovals }
}
