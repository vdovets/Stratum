import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authorizeAction, classifyAction, decideAction } from '../actions.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(ROOT, 'actions.json'), 'utf8'))

test('manifest declares all four classes and unique action ids', () => {
  const ids = manifest.actions.map((action) => action.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual([...new Set(manifest.actions.map((action) => action.class))].sort(), ['A', 'B', 'C', 'D'])
})

test('A action is allowed without yes and journals', () => {
  const action = decideAction('tags.state')
  assert.equal(action.class, 'A')
  assert.equal(action.requiresApproval, false)
  assert.equal(action.journal, true)
  assert.equal(action.allowed, true)
})

test('B action is allowed without yes and journals', () => {
  const action = classifyAction('module.docs')
  assert.equal(action.class, 'B')
  assert.equal(action.journal, true)
  assert.equal(action.requiresApproval, false)
  assert.equal(decideAction('module.docs').allowed, true)
})

test('C/D require ownerApproved=true', () => {
  for (const id of ['module.install', 'module.disable', 'module.rollback', 'module.reset', 'tags.tag']) {
    const denied = decideAction(id)
    assert.equal(denied.requiresApproval, true, id)
    assert.equal(denied.allowed, false, id)
    assert.equal(decideAction(id, { ownerApproved: true }).allowed, true, id)
  }
})

test('unknown action is rejected, not guessed', () => {
  assert.throws(() => classifyAction('tags.unknown'), /unknown action/)
})

test('A/B authorize only with a journal callback; C/D need owner approval first', () => {
  const entries = []
  const a = authorizeAction('tags.state', { journal: (entry) => entries.push(entry) })
  assert.equal(a.journaled, true)
  assert.equal(entries[0].class, 'A')
  assert.throws(() => authorizeAction('tags.state'), /journal callback required/)
  const d = authorizeAction('tags.tag', { ownerApproved: true, journal: (entry) => entries.push(entry) })
  assert.equal(d.journaled, true)
  assert.equal(entries[1].class, 'D')
  assert.equal(authorizeAction('tags.tag', { journal: () => {} }).allowed, false)
  assert.throws(() => authorizeAction('tags.tag', { ownerApproved: true }), /journal callback required/)
})

test('appendJournal writes an A/D entry to the supplied file', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { appendJournal } = await import('../journal.js')
  const dir = mkdtempSync(join(tmpdir(), 'tags-journal-'))
  try {
    const file = join(dir, 'actions.jsonl')
    authorizeAction('tags.state', { journal: (entry) => appendJournal(file, entry) })
    const line = JSON.parse(readFileSync(file, 'utf8').trim())
    assert.equal(line.id, 'tags.state')
    assert.equal(line.class, 'A')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
