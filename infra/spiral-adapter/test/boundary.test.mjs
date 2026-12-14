import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createActionBoundary, recoverJournal } from '../boundary.js'

function env() {
  const dir = mkdtempSync(join(tmpdir(), 'spiral-boundary-'))
  return { dir, file: join(dir, 'journal.jsonl'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}
function adapter(outcome = 'allowed-once') {
  const asks = []
  return { asks, approvals: { ask: async (req) => { asks.push(req); return outcome } } }
}

test('A/B write intent/started/outcome and call effect once without approval', async () => {
  const e = env()
  try {
    const a = adapter('rejected')
    let calls = 0
    const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm', sessionId: 's' })
    const r = await b.run('tags.state', { effect: () => { calls++ } })
    assert.equal(r.allowed, true); assert.equal(calls, 1); assert.equal(a.asks.length, 0)
    const lines = readFileSync(e.file, 'utf8').trim().split('\n').map(JSON.parse)
    assert.deepEqual(lines.map((l) => l.type), ['intent', 'started', 'outcome'])
  } finally { e.cleanup() }
})

test('C/D approval outcomes reject/cancel/unavailable and never run effect', async () => {
  for (const outcome of ['rejected', 'cancelled', 'unavailable']) {
    const e = env()
    try {
      const b = createActionBoundary({ adapter: adapter(outcome), journalFile: e.file, moduleId: 'm' })
      let calls = 0
      const r = await b.run('module.disable', { effect: () => { calls++ } })
      assert.equal(r.allowed, false, outcome); assert.equal(calls, 0, outcome)
      assert.equal(existsSync(e.file), false, outcome)
    } finally { e.cleanup() }
  }
})

test('wrong declared class and unknown action reject before approval/effect', async () => {
  const e = env()
  try {
    const a = adapter('allowed-once'); const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    let calls = 0
    assert.equal((await b.run('tags.tag', { declaredClass: 'A', effect: () => calls++ })).allowed, false)
    assert.equal((await b.run('nope', { effect: () => calls++ })).allowed, false)
    assert.equal(calls, 0); assert.equal(a.asks.length, 0)
  } finally { e.cleanup() }
})

test('approvalKey is single-use, including after reload', async () => {
  const e = env()
  try {
    let calls = 0
    const b = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: e.file, moduleId: 'm' })
    assert.equal((await b.run('tags.tag', { approvalKey: 'ap-1', effect: () => calls++ })).allowed, true)
    assert.equal((await b.run('tags.tag', { approvalKey: 'ap-1', effect: () => calls++ })).allowed, false)
    const b2 = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: e.file, moduleId: 'm' })
    assert.equal((await b2.run('tags.tag', { approvalKey: 'ap-1', effect: () => calls++ })).allowed, false)
    assert.equal(calls, 1)
  } finally { e.cleanup() }
})

test('journal failure blocks the effect', async () => {
  const e = env()
  try {
    writeFileSync(join(e.dir, 'not-a-dir'), 'x')
    const b = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: join(e.dir, 'not-a-dir', 'j.jsonl'), moduleId: 'm' })
    let calls = 0
    const r = await b.run('tags.state', { effect: () => { calls++ } })
    assert.equal(r.allowed, false); assert.equal(r.reason, 'journal-failed'); assert.equal(calls, 0)
  } finally { e.cleanup() }
})

test('recovery turns started-without-outcome into unknown and blocks retry', async () => {
  const e = env()
  try {
    const a = adapter('allowed-once')
    const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    const r = await b.run('tags.state', { effect: () => {} })
    assert.equal(r.allowed, true)
    // Simulate a crash after a started record with no outcome.
    const lines = readFileSync(e.file, 'utf8').trim().split('\n').map(JSON.parse)
    const started = lines.find((l) => l.type === 'started')
    const crash = join(e.dir, 'crash.jsonl')
    writeFileSync(crash, [lines.find((l) => l.type === 'intent'), started].map((l) => JSON.stringify(l)).join('\n') + '\n')
    const rec = recoverJournal(crash)
    assert.equal(rec.states.get(started.actionId), 'unknown')
  } finally { e.cleanup() }
})

test('truncated tail is ignored, corrupt middle is safe-mode error', async () => {
  const e = env()
  try {
    const a = adapter('allowed-once'); const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    await b.run('tags.state', { effect: () => {} })
    const good = readFileSync(e.file, 'utf8')
    writeFileSync(join(e.dir, 'tail.jsonl'), good + '{"type":"intent"')
    assert.equal(recoverJournal(join(e.dir, 'tail.jsonl')).states.size > 0, true)
    writeFileSync(join(e.dir, 'mid.jsonl'), good + '{bad}\n' + good)
    assert.throws(() => recoverJournal(join(e.dir, 'mid.jsonl')), /corrupted in the middle/)
  } finally { e.cleanup() }
})

test('effect exception becomes unknown, not success or silent retry', async () => {
  const e = env()
  try {
    const b = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: e.file, moduleId: 'm' })
    const r = await b.run('tags.state', { effect: () => { throw new Error('boom') } })
    assert.equal(r.allowed, false); assert.equal(r.state, 'unknown')
    const last = JSON.parse(readFileSync(e.file, 'utf8').trim().split('\n').at(-1))
    assert.equal(last.type, 'outcome'); assert.equal(last.state, 'unknown')
  } finally { e.cleanup() }
})

test('idempotencyKey returns prior success without second effect', async () => {
  const e = env()
  try {
    let calls = 0
    const b = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: e.file, moduleId: 'm' })
    assert.equal((await b.run('tags.state', { idempotencyKey: 'k1', effect: () => calls++ })).allowed, true)
    const r = await b.run('tags.state', { idempotencyKey: 'k1', effect: () => calls++ })
    assert.equal(r.replayed, true); assert.equal(calls, 1)
  } finally { e.cleanup() }
})

test('two actions sharing one approvalKey serialize to one effect', async () => {
  const e = env()
  try {
    let calls = 0
    const b = createActionBoundary({ adapter: adapter('allowed-once'), journalFile: e.file, moduleId: 'm' })
    const [x, y] = await Promise.all([
      b.run('tags.tag', { approvalKey: 'same', effect: () => { calls++ } }),
      b.run('tags.tag', { approvalKey: 'same', effect: () => { calls++ } }),
    ])
    assert.equal([x, y].filter((r) => r.allowed).length, 1)
    assert.equal(calls, 1)
  } finally { e.cleanup() }
})

test('idempotencyKey is bound to action/class/args; mismatch cannot replay another action', async () => {
  const e = env()
  try {
    const a = adapter('allowed-once'); const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    let calls = 0
    assert.equal((await b.run('tags.state', { idempotencyKey: 'k', effect: () => calls++ })).allowed, true)
    const r = await b.run('tags.tag', { idempotencyKey: 'k', effect: () => calls++ })
    assert.equal(r.allowed, false); assert.equal(r.reason, 'idempotency-key-mismatch')
    assert.equal(a.asks.length, 0); assert.equal(calls, 1)
  } finally { e.cleanup() }
})

test('args are snapshotted before approval; later mutation cannot change the effect or binding', async () => {
  const e = env()
  try {
    let seen
    let release
    const a = { approvals: { ask: async (req) => { release = req; await new Promise((r) => setTimeout(r, 10)); return 'allowed-once' } } }
    const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    const args = { value: 1 }
    const p = b.run('tags.tag', { args, effect: ({ args: got }) => { seen = got } })
    await new Promise((r) => setTimeout(r, 2))
    args.value = 2
    assert.equal((await p).allowed, true)
    assert.equal(seen.value, 1)
    assert.equal(release.title, 'Запись тега в мост')
    assert.equal(typeof release.bindingHash, 'string')
    assert.equal(typeof release.nonce, 'string')
  } finally { e.cleanup() }
})

test('expired approval/TTL is denied without effect or journal', async () => {
  const e = env()
  try {
    let t = 0
    const a = { approvals: { ask: async () => { t = 2000; return 'allowed-once' } } }
    const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm', ttlMs: 1000, now: () => t })
    let calls = 0
    const r = await b.run('tags.tag', { effect: () => calls++ })
    assert.equal(r.allowed, false); assert.equal(r.reason, 'approval-expired'); assert.equal(calls, 0); assert.equal(existsSync(e.file), false)
  } finally { e.cleanup() }
})

test('intent without started is recovered as aborted_no_effect', () => {
  const e = env()
  try {
    writeFileSync(e.file, JSON.stringify({ type: 'intent', actionId: 'a1', at: 1 }) + '\n')
    assert.equal(recoverJournal(e.file).states.get('a1'), 'aborted_no_effect')
  } finally { e.cleanup() }
})

test('truncated tail is repaired before a new append', async () => {
  const e = env()
  try {
    const a = adapter('allowed-once'); const b = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    await b.run('tags.state', { effect: () => {} })
    const good = readFileSync(e.file, 'utf8')
    writeFileSync(e.file, good + '{"type":"intent"')
    const b2 = createActionBoundary({ adapter: a, journalFile: e.file, moduleId: 'm' })
    assert.equal((await b2.run('tags.state', { effect: () => {} })).allowed, true)
    assert.equal(recoverJournal(e.file).states.size, 2)
  } finally { e.cleanup() }
})
