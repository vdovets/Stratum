import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendJournal } from '../../dsh-tags/journal.js'
import { runAction } from '../action-gate.js'

function adapter(ask) {
  return { approvals: { ask } }
}

test('A and B never ask and journal through appendJournal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spiral-gate-'))
  try {
    const file = join(dir, 'actions.jsonl')
    let asked = 0
    const result = await runAction(adapter(async () => { asked++; return 'rejected' }), 'tags.state', {
      journal: (entry) => appendJournal(file, entry),
    })
    assert.equal(result.allowed, true)
    assert.equal(asked, 0)
    assert.equal(JSON.parse(readFileSync(file, 'utf8').trim()).class, 'A')
    const b = await runAction(adapter(async () => { asked++; return 'rejected' }), 'module.docs', {
      journal: (entry) => appendJournal(file, entry),
    })
    assert.equal(b.allowed, true)
    assert.equal(asked, 0)
    const lines = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
    assert.equal(lines[1].class, 'B')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('C/D ask the existing approval path; allowed-once journals, rejection does not', async () => {
  const entries = []
  let asks = 0
  const allowed = await runAction(adapter(async (req) => {
    asks++
    assert.equal(req.tool, 'module.disable')
    return 'allowed-once'
  }), 'module.disable', { journal: (entry) => entries.push(entry) })
  assert.equal(allowed.allowed, true)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].class, 'C')

  const denied = await runAction(adapter(async () => 'rejected'), 'tags.tag', {
    journal: (entry) => entries.push(entry),
  })
  assert.equal(denied.allowed, false)
  assert.equal(entries.length, 1)
  assert.equal(asks, 1)
})

test('approval errors and no answer are fail-closed', async () => {
  for (const outcome of ['unavailable', 'cancelled', 'rejected']) {
    const result = await runAction(adapter(async () => outcome), 'module.install', { journal: () => {} })
    assert.equal(result.allowed, false, outcome)
  }
  const thrown = await runAction(adapter(async () => { throw new Error('no responder') }), 'tags.tag', { journal: () => {} })
  assert.equal(thrown.allowed, false)
})

test('unknown action is rejected before any approval call', async () => {
  let asked = 0
  await assert.rejects(() => runAction(adapter(async () => { asked++; return 'allowed-once' }), 'nope'), /unknown action/)
  assert.equal(asked, 0)
})
