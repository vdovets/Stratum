#!/usr/bin/env node
/**
 * Owner gate for Stratum API v1 writes.
 * Usage:
 *   node scripts/api-approval.mjs --request <action> --reason <text>
 *   node scripts/api-approval.mjs --allow <id> [--note <text>]
 *   node scripts/api-approval.mjs --reject <id> [--note <text>]
 *   node scripts/api-approval.mjs --list
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApproval, decideApproval, listApprovals } from '../infra/spiral-home/api-approval.mjs'

export function parseArgs(argv = []) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i += 1 } else out[key] = true
  }
  return out
}

export function runCli(argv = [], { root = process.cwd(), now = Date.now() } = {}) {
  const a = parseArgs(argv)
  if (a.request) {
    const r = createApproval(root, { action: String(a.request), reason: a.reason === undefined || a.reason === true ? '' : String(a.reason), now })
    return { code: r.ok ? 0 : 1, body: r }
  }
  if (a.allow || a.reject) {
    const id = String(a.allow || a.reject)
    const r = decideApproval(root, id, a.allow ? 'allow' : 'reject', { now, note: a.note === undefined || a.note === true ? '' : String(a.note) })
    return { code: r.ok ? 0 : 1, body: r }
  }
  if (a.list) return { code: 0, body: listApprovals(root, { now }) }
  return { code: 2, body: { ok: false, error: 'usage', usage: '--request <action> --reason <text> | --allow <id> | --reject <id> | --list' } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = runCli(process.argv.slice(2), { root: resolve(process.env.STRATUM_ROOT || process.cwd()) })
  console.log(JSON.stringify(r.body, null, 2))
  process.exitCode = r.code
}
