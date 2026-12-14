import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAction } from '../action-gate.js'

function adapter(ask) { return { approvals: { ask } } }
function env() { const dir = mkdtempSync(join(tmpdir(), 'spiral-gate-')); return { dir, file: join(dir, 'actions.jsonl'), cleanup: () => rmSync(dir, { recursive: true, force: true }) } }

test('A and B never ask and journal through the WAL boundary', async () => {
  const e = env()
  try {
    let asked = 0
    const a = await runAction(adapter(async () => { asked++; return 'rejected' }), 'tags.state', { journalFile: e.file })
    const b = await runAction(adapter(async () => { asked++; return 'rejected' }), 'module.docs', { journalFile: e.file })
    assert.equal(a.allowed, true); assert.equal(b.allowed, true); assert.equal(asked, 0)
    const intents = readFileSync(e.file, 'utf8').trim().split('\n').map(JSON.parse).filter((l) => l.type === 'intent')
    assert.deepEqual(intents.map((l) => l.class), ['A', 'B'])
  } finally { e.cleanup() }
})

test('C/D ask approval; allowed journals, rejection does not', async () => {
  const e = env()
  try {
    let asks = 0
    const allowed = await runAction(adapter(async (req) => { asks++; assert.equal(req.tool, 'module.disable'); return 'allowed-once' }), 'module.disable', { journalFile: e.file })
    assert.equal(allowed.allowed, true); assert.equal(asks, 1)
    const before = readFileSync(e.file, 'utf8').trim().split('\n').length
    const denied = await runAction(adapter(async () => 'rejected'), 'tags.tag', { journalFile: e.file })
    assert.equal(denied.allowed, false)
    assert.equal(readFileSync(e.file, 'utf8').trim().split('\n').length, before)
  } finally { e.cleanup() }
})

test('approval errors and no answer are fail-closed', async () => {
  const e = env()
  try {
    for (const outcome of ['unavailable', 'cancelled', 'rejected']) {
      assert.equal((await runAction(adapter(async () => outcome), 'module.install', { journalFile: e.file })).allowed, false, outcome)
    }
    const thrown = await runAction(adapter(async () => { throw new Error('no responder') }), 'tags.tag', { journalFile: e.file })
    assert.equal(thrown.allowed, false)
    assert.equal(existsSync(e.file), false)
  } finally { e.cleanup() }
})

test('unknown action is rejected before any approval call', async () => {
  const e = env()
  try {
    let asked = 0
    const r = await runAction(adapter(async () => { asked++; return 'allowed-once' }), 'nope', { journalFile: e.file })
    assert.equal(r.allowed, false); assert.equal(r.reason, 'unknown-action'); assert.equal(asked, 0)
  } finally { e.cleanup() }
})
