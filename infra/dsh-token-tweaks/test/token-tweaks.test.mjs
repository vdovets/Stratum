import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULTS, readSettings, writeSettings, applyServices, apply } from '../index.js'

test('settings: defaults and round-trip to var/token-tweaks.json', () => {
  const root = mkdtempSync(join(tmpdir(), 'token-tweaks-'))
  assert.deepEqual(readSettings(root), DEFAULTS)
  assert.equal(DEFAULTS.deferSkill, true)
  assert.equal(DEFAULTS.deferSubagentFork, true)
  const next = writeSettings(root, { deferSubagent: true })
  assert.equal(next.deferSubagent, true)
  assert.equal(readSettings(root).deferSubagent, true)
})

test('applyServices: early compaction and short pruner are reversible', () => {
  const compaction = { config: { thresholdRatio: 0.6, retainRatio: 0.1, maxTokens: 999 } }
  const pruner = { config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 } }
  const base = { compaction: { ...compaction.config }, pruner: { ...pruner.config } }
  const a = applyServices(compaction, pruner, base, { earlyCompaction: true, shortPruner: true })
  assert.equal(a.compaction, true)
  assert.equal(compaction.config.thresholdRatio, 0.4)
  assert.equal(compaction.config.retainRatio, 0.06)
  assert.equal(compaction.config.maxTokens, 999)
  assert.equal(pruner.config.thresholdChars, 4096)
  assert.equal(pruner.config.headChars, 2048)
  assert.equal(pruner.config.tailChars, 512)
  applyServices(compaction, pruner, base, { earlyCompaction: false, shortPruner: false })
  assert.equal(compaction.config.thresholdRatio, 0.6)
  assert.equal(pruner.config.thresholdChars, 8192)
})

test('routes: state and set toggle boolean keys', async () => {
  const root = mkdtempSync(join(tmpdir(), 'token-tweaks-'))
  const routes = []
  const ctx = {
    get: (name) => name === 'compaction' ? { config: { thresholdRatio: 0.6, retainRatio: 0.1 } } : { config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 } },
    connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } },
    effect: (fn) => fn(),
  }
  apply(ctx, { root })
  const state = routes.find((r) => r.path.endsWith('/state'))
  const set = routes.find((r) => r.path.endsWith('/set'))
  assert.equal(state.methods[0], 'GET')
  const s = await (await state.fetch(new Request('http://x/api/stratum-token-tweaks/state'))).json()
  assert.equal(s.ok, true)
  assert.equal(s.settings.earlyCompaction, true)
  const r = await set.fetch(new Request('http://x/api/stratum-token-tweaks/set', { method: 'POST', body: JSON.stringify({ key: 'deferWorkflow', value: true }) }))
  const j = await r.json()
  assert.equal(j.ok, true)
  assert.equal(j.settings.deferWorkflow, true)
  assert.equal(j.applied.pruner, true)
  const bad = await set.fetch(new Request('http://x/api/stratum-token-tweaks/set', { method: 'POST', body: JSON.stringify({ key: 'nope', value: true }) }))
  assert.equal(bad.status, 400)
})
