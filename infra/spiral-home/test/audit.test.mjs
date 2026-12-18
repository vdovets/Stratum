import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildAudit, readAudit, SCHEMA } from '../audit.mjs'

const report = {
  windowDays: 7,
  root: '/tmp/sessions',
  totals: { sessions: 2, requests: 10, input: 100, cacheRead: 900, cacheWrite: 0, output: 50, avgPrompt: 1000 },
  sessions: [{ id: 's1' }],
  schema: { total: 3000, servers: [{ name: 'mcp:mail', count: 2, tokens: 2500 }, { name: 'core:read', count: 4, tokens: 500 }] },
}
const budget = { agents: { tokens: 100 }, skills: { tokens: 50 }, schema: { core: 500, mcp: 2500 } }
test('buildAudit aggregates real fields and honest cost', () => {
  const out = buildAudit({ report, budget, finance: { totals: { costUsd: 1.5, pricedRequests: 10, sessions: 2 }, period: { days: 30 } }, generatedAt: '2026-12-18T00:00:00Z' })
  assert.equal(out.ok, true)
  assert.equal(out.schema, SCHEMA)
  assert.equal(out.totals.total, 1050)
  assert.equal(out.cacheHitRate, 0.9)
  assert.equal(out.byServer[0].name, 'mcp:mail')
  assert.equal(out.byServer[0].share, 2500 / 3000)
  assert.equal(out.byPromptPart.agents, 100)
  assert.equal(out.byPromptPart.otherPrompt, 0)
  assert.equal(out.costEstimate.usd, 1.5)
  assert.equal(out.costEstimate.perRequest, 1.5 / 10)
  assert.ok(Array.isArray(out.sessions))
  assert.match(out.costEstimate.note, /может отличаться/)
  assert.ok(out.advice.some((x) => x.includes('MCP')))
})
test('buildAudit empty is honest, not zeros', () => {
  const out = buildAudit({ report: null })
  assert.equal(out.ok, false)
  assert.match(out.empty, /нет данных/)
  assert.equal(out.totals, undefined)
})
test('readAudit returns cached file and honest empty/missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'audit-'))
  const missing = readAudit(root, () => 0)
  assert.equal(missing.ok, false)
  assert.equal(JSON.parse(JSON.stringify(missing)).schema, SCHEMA)
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'var', 'context-audit.json'), JSON.stringify({ schema: 'context-audit/1', ok: true, totals: {} }))
  assert.equal(readAudit(root).ok, true)
})
