import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCacheHealth, PREFIX_WARNINGS } from './cache-health.mjs'

test('buildCacheHealth: честные доли и формулы из usage', () => {
  const h = buildCacheHealth({ totals: { sessions: 2, requests: 10, input: 100, cacheRead: 900, cacheWrite: 100, output: 50 } }, { days: 7 })
  assert.equal(h.schema, 'cache-health/1')
  assert.equal(h.hasData, true)
  assert.equal(h.promptTokens, 1100)
  assert.equal(h.cacheReadSharePct, 81.8)
  assert.equal(h.inputSharePct, 9.1)
  assert.equal(h.cacheWriteSharePct, 9.1)
  assert.equal(h.hitPct, 90)
  assert.match(h.formulas.cacheReadSharePct, /cacheRead \/ \(input \+ cacheRead \+ cacheWrite\)/)
  assert.match(h.formulas.hitPct, /не API hit-rate/)
  assert.ok(h.prefixWarnings.length >= 3)
  assert.ok(h.rules.some((r) => /Один эксперимент/.test(r)))
  assert.match(h.note, /оценка/)
})

test('buildCacheHealth: нет данных — честно пусто, без ложных процентов', () => {
  const h = buildCacheHealth({ totals: { sessions: 0, requests: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 } })
  assert.equal(h.hasData, false)
  assert.equal(h.cacheReadSharePct, null)
  assert.equal(h.hitPct, null)
  assert.match(h.note, /честно пусто/)
  assert.ok(PREFIX_WARNINGS.some((w) => /префикс/.test(w)))
})
