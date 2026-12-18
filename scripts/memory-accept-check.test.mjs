import test from 'node:test'
import assert from 'node:assert/strict'
import { needsAcceptance, runAcceptance } from './memory-accept-check.mjs'

test('needsAcceptance: только карта и локальная память', () => {
  assert.equal(needsAcceptance(['docs/knowledge-map.md']), true)
  assert.equal(needsAcceptance(['scripts/memory.mjs']), true)
  assert.equal(needsAcceptance(['scripts/knowledge-map.mjs']), true)
  assert.equal(needsAcceptance(['docs/other.md']), false)
  assert.equal(needsAcceptance([]), false)
})

test('runAcceptance: изолированный индекс и отказ при провале порога', () => {
  let calls = []
  const fake = (cmd, args) => {
    calls.push(args)
    const index = args[args.indexOf('--index') + 1]
    assert.match(index, /memory-accept-.*memory\.sqlite$/)
    assert.ok(!args.includes('--recall'), 'использует штатный recall-путь memory.mjs')
    return { status: 1, stdout: 'попаданий в топ-3: 5/8 (порог 6/8) — не набрано' }
  }
  const bad = runAcceptance({ spawn: fake, mkdtemp: () => '/tmp/memory-accept-test', rm: () => {} })
  assert.equal(bad.ok, false)
  assert.match(bad.out, /5\/8/)
  assert.equal(calls.length, 1)
})

test('main: --files без значения не пропускает гейт молча', async () => {
  const { main } = await import('./memory-accept-check.mjs')
  const errors = []
  const orig = console.error
  console.error = (...a) => errors.push(a.join(' '))
  try {
    assert.equal(main(['--files']), 2)
  } finally {
    console.error = orig
  }
  assert.match(errors.join(' '), /требует список файлов/)
})
