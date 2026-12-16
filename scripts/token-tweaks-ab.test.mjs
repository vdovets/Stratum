import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, metrics, renderReport } from './token-tweaks-ab.mjs'

test('A/B: before/after/mixed and percentage metrics', () => {
  const mk = (first, last, requests, promptSum, outputSum, headerTokens) => ({ first, last, requests, promptSum, outputSum, total: promptSum + outputSum, headerTokens })
  const c = classify([mk(0, 1, 2, 200, 20, 4800), mk(2, 3, 4, 100, 10, 4316), mk(1, 4, 1, 10, 1, 0)], 2)
  assert.equal(c.before.length, 1)
  assert.equal(c.after.length, 1)
  assert.equal(c.mixed.length, 1)
  const a = metrics(c.after)
  assert.equal(a.avgPrompt, 25)
  assert.equal(a.avgSchemaTokens, 4316)
  assert.match(renderReport(c, { afterIso: 'x' }).join('\n'), /-75%/)
})
