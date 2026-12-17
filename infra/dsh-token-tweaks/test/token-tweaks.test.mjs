import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULTS, CATALOG, readSettings, writeSettings, applyServices, apply } from '../index.js'
import { AI_DEFAULTS, AI_CATALOG, AI_TIMEOUT_MS, AI_NUM_PREDICT, runLocalAiTask, taskAllowed } from '../ai.mjs'

test('settings: defaults and round-trip to var/token-tweaks.json', () => {
  const root = mkdtempSync(join(tmpdir(), 'token-tweaks-'))
  assert.deepEqual(readSettings(root), DEFAULTS)
  assert.equal(DEFAULTS.deferSkill, true)
  assert.equal(DEFAULTS.deferSubagentFork, true)
  assert.equal(DEFAULTS.autoContinue, true)
  assert.equal(DEFAULTS.visionGuard, true)
  assert.equal(DEFAULTS.stepNoAiSummary, true)
  assert.equal(DEFAULTS.localAiEnabled, true)
  assert.equal(DEFAULTS.localAiDebts, false)
  assert.equal(AI_CATALOG.every((x) => x.group === 'ai'), true)
  assert.ok(CATALOG.find((x) => x.key === 'autoContinue'), 'нет галки autoContinue')
  assert.ok(CATALOG.find((x) => x.key === 'visionGuard'), 'нет галки visionGuard')
  assert.ok(CATALOG.find((x) => x.key === 'stepNoAiSummary'), 'нет галки stepNoAiSummary')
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


test('AI toggles: task is off by default, on only when master+task checked', async () => {
  assert.equal(taskAllowed(AI_DEFAULTS, 'debts'), false)
  const disabled = await runLocalAiTask({ task: 'debts', input: '- [ ] P2. Долг', settings: AI_DEFAULTS })
  assert.equal(disabled.ok, true)
  assert.equal(disabled.fallback, true)
  assert.equal(disabled.localAi, false)
  assert.match(disabled.draft, /Долг/)
  const settings = { ...AI_DEFAULTS, localAiDebts: true }
  assert.equal(taskAllowed(settings, 'debts'), true)
})

test('AI task: timeout/unreachable returns deterministic fallback fast', async () => {
  const settings = { ...AI_DEFAULTS, localAiDebts: true }
  const start = Date.now()
  const r = await runLocalAiTask({
    task: 'debts', input: '- [ ] P2. Один', settings, timeoutMs: 100,
    fetchImpl: (url, opts) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(new Error('aborted')))),
  })
  assert.equal(r.ok, true)
  assert.equal(r.localAi, false)
  assert.equal(r.fallback, true)
  assert.match(r.reason, /ollama:/)
  assert.ok(Date.now() - start < 1500)
})

test('AI route: returns fallback when toggle off and can be toggled', async () => {
  const root = mkdtempSync(join(tmpdir(), 'token-tweaks-'))
  const routes = []
  const ctx = { get: () => null, connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } }, effect: (fn) => fn() }
  apply(ctx, { root, aiTimeoutMs: 100 })
  const set = routes.find((r) => r.path.endsWith('/set'))
  const setRes = await set.fetch(new Request('http://x/api/stratum-token-tweaks/set', { method: 'POST', body: JSON.stringify({ key: 'localAiDebts', value: true }) }))
  assert.equal((await setRes.json()).settings.localAiDebts, true)
  const ai = routes.find((r) => r.path.endsWith('/ai/run'))
  const res = await ai.fetch(new Request('http://x/api/stratum-token-tweaks/ai/run', { method: 'POST', body: JSON.stringify({ task: 'debts', input: '- [ ] P2. Долг' }) }))
  const j = await res.json()
  assert.equal(j.ok, true)
  assert.equal(j.result.task, 'debts')
  assert.equal(j.result.fallback, true)
  const bad = await ai.fetch(new Request('http://x/api/stratum-token-tweaks/ai/run', { method: 'POST', body: JSON.stringify({ task: 'nope' }) }))
  assert.equal(bad.status, 400)
})


test('AI task: success path returns local AI draft without fallback', async () => {
  const settings = { ...AI_DEFAULTS, localAiFacts: true }
  const r = await runLocalAiTask({
    task: 'facts', input: 'Текст про токены', settings, timeoutMs: 1000,
    fetchImpl: async () => ({ ok: true, json: async () => ({ message: { content: 'Факт: токен ценен.' } }) }),
  })
  assert.equal(r.ok, true)
  assert.equal(r.localAi, true)
  assert.equal(r.fallback, false)
  assert.equal(r.draft, 'Факт: токен ценен.')
})

test('AI task defaults: 60s timeout, 120 tokens and handoff note 12s', async () => {
  assert.equal(AI_TIMEOUT_MS, 60000)
  assert.equal(AI_NUM_PREDICT, 120)
  assert.match(AI_CATALOG.find((x) => x.key === 'localAiHandoff').note, /12 с/)
  let body
  const settings = { ...AI_DEFAULTS, localAiFacts: true }
  const r = await runLocalAiTask({
    task: 'facts', input: 'Текст', settings, timeoutMs: 1000,
    fetchImpl: async (url, opts) => { body = JSON.parse(opts.body); return { ok: true, json: async () => ({ message: { content: 'Факт.' } }) } },
  })
  assert.equal(r.localAi, true)
  assert.equal(body.options.num_predict, 120)
})
