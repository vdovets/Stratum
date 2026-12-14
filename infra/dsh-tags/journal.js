/**
 * Minimal action-journal writer for @stratum/tags. The caller supplies the
 * file path; this module never reads a secret and never chooses a production
 * path. E2.2 wires it to the adapter's journal location.
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export function appendJournal(file, entry) {
  if (!file) throw new Error('journal file required')
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify({
    at: new Date().toISOString(),
    id: entry.id,
    class: entry.class,
    title: entry.title,
  }) + '\n')
}
