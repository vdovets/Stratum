import test from 'node:test'
import assert from 'node:assert/strict'
import { needsAcceptance, runAcceptance } from './memory-accept-check.mjs'

test('needsAcceptance: только карта и локальная память', () => {
  assert.equal(needsAcceptance(['docs/knowledge-map.md']), true)
  assert.equal(needsAcceptance(['scripts/memory.mjs']), true)
  assert.equal(needsAcceptance(['docs/other.md']), false)
  assert.equal(needsAcceptance([]), false)
})

test('runAcceptance: порог приёмки 6/8 и изолированный индекс', () => {
  const r = runAcceptance()
  assert.equal(r.ok, true, r.out)
  assert.match(r.out, /попаданий в топ-3: 8\/8 \(порог 6\/8\) — ок/)
})
