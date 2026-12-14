/**
 * @file Pure action policy for @stratum/tags: the manifest declares A–D;
 * this module classifies an action and decides whether owner approval is
 * required. It does not perform HTTP writes or replace the E2 approval gate.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

const CLASSES = Object.freeze({
  A: Object.freeze({ requiresApproval: false, journal: true }),
  B: Object.freeze({ requiresApproval: false, journal: true }),
  C: Object.freeze({ requiresApproval: true, journal: true }),
  D: Object.freeze({ requiresApproval: true, journal: true }),
})

/** Read the manifest from disk so the declared classes stay authoritative. */
const manifest = JSON.parse(readFileSync(join(HERE, 'actions.json'), 'utf8'))
const byId = new Map(manifest.actions.map((action) => [action.id, action]))

export function classifyAction(id) {
  const action = byId.get(id)
  if (!action) throw new Error(`unknown action: ${id}`)
  const rule = CLASSES[action.class]
  if (!rule) throw new Error(`unknown action class: ${action.class}`)
  return Object.freeze({
    id: action.id,
    title: action.title,
    class: action.class,
    requiresApproval: rule.requiresApproval,
    journal: rule.journal,
  })
}

export function decideAction(id, { ownerApproved = false } = {}) {
  const action = classifyAction(id)
  return {
    ...action,
    allowed: !action.requiresApproval || ownerApproved === true,
  }
}

/**
 * Authorize an action and require a journal callback for its declared entry.
 * The callback is supplied by the adapter (E2.2); this module never writes a
 * file or emits a side effect on its own.
 */
export function authorizeAction(id, { ownerApproved = false, journal } = {}) {
  const decision = decideAction(id, { ownerApproved })
  if (!decision.allowed || !decision.journal) return { ...decision, journaled: false }
  if (typeof journal !== 'function') throw new Error(`journal callback required: ${id}`)
  journal({ id: decision.id, class: decision.class, title: decision.title })
  return { ...decision, journaled: true }
}
