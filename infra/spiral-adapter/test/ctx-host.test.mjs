import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAdapter } from '../index.js'
import { createCtxHost } from '../ctx-host.js'
import { runAction } from '../action-gate.js'

function fakeCtx(outcome = 'allowed-once') {
  const calls = []
  return {
    calls,
    on: (name, handler) => { calls.push(['on', name]); return () => {} },
    approval: { request: async (req) => { calls.push(['approval', req]); return outcome } },
    hotReload: { enabled: true },
  }
}

test('ctx host calls the existing approval path with the current agent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spiral-ctx-'))
  try {
    const ctx = fakeCtx('allowed-once')
    const host = createCtxHost(ctx, { agent: { id: 'agent-1' } })
    const adapter = createAdapter(host)
    const result = await runAction(adapter, 'module.disable', { journalFile: join(dir, 'actions.jsonl') })
    assert.equal(result.allowed, true)
    const call = ctx.calls.find(([kind]) => kind === 'approval')[1]
    assert.equal(call.toolName, 'module.disable')
    assert.equal(call.agent.id, 'agent-1')
    const lines = readFileSync(join(dir, 'actions.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    assert.equal(lines.find((l) => l.type === 'intent').class, 'C')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('ctx host returns unavailable without an agent or approval service, so the action is denied', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spiral-ctx-'))
  try {
    const noAgent = createAdapter(createCtxHost(fakeCtx(), {}))
    const denied = await runAction(noAgent, 'module.install', { journalFile: join(dir, 'actions.jsonl') })
    assert.equal(denied.allowed, false)

    const noApproval = createAdapter(createCtxHost({ on: () => () => {} }, { agent: { id: 'a' } }))
    const denied2 = await runAction(noApproval, 'module.install', { journalFile: join(dir, 'actions.jsonl') })
    assert.equal(denied2.allowed, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('ctx host delegates events and credentials shapes', async () => {
  const ctx = fakeCtx()
  ctx.credentials = { describe: async () => ({ configured: false, writable: false }) }
  const adapter = createAdapter(createCtxHost(ctx, { agent: { id: 'a' } }))
  assert.equal(typeof adapter.events.subscribe('session/event', () => {}), 'function')
  assert.deepEqual(await adapter.credentials.describe('tags'), { configured: false, writable: false })
  assert.equal(adapter.hotReload.enabled, true)
})
