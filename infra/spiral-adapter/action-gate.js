/**
 * Legacy action-gate entry point, now a thin facade over the WAL boundary.
 * There is one approval/journal path: boundary.js. Callers must supply a
 * journalFile so the WAL guarantee (intent before effect) cannot be skipped.
 */
import { createActionBoundary } from './boundary.js'

export async function runAction(adapter, id, options = {}) {
  if (!options.journalFile) throw new Error('journalFile required (WAL boundary)')
  const boundary = createActionBoundary({
    adapter,
    journalFile: options.journalFile,
    moduleId: options.moduleId ?? 'spiral-adapter',
    version: options.version ?? '0.1.0',
    ttlMs: options.ttlMs,
    now: options.now,
  })
  return boundary.run(id, options)
}
