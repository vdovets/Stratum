import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyAction, decideAction } from '../actions.js'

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
