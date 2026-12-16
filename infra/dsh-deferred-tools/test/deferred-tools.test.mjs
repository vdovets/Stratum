import test from 'node:test'
import assert from 'node:assert/strict'
import { markDeferred, apply, DEFAULT_HOT } from '../index.js'

test('markDeferred: горячие без флага, остальные deferred', () => {
  const defs = [{ name: 'bash' }, { name: 'schedule_create' }, { name: 'x', deferLoading: true }]
  const out = markDeferred(defs, ['bash'])
  assert.equal(out[0].deferLoading, undefined)
  assert.equal(out[1].deferLoading, true)
  assert.equal(out[2].deferLoading, true)
  assert.equal(DEFAULT_HOT.includes('bash'), true)
})

test('apply: оборачивает definitions и восстанавливает при dispose', () => {
  const original = function definitions() { return [{ name: 'bash' }, { name: 'schedule_create' }] }
  const tools = { definitions: original }
  let dispose
  const ctx = { tools, effect: (fn) => { dispose = fn() }, logger: null }
  apply(ctx, { hot: ['bash'] })
  assert.notEqual(tools.definitions, original)
  assert.equal(tools.definitions()[1].deferLoading, true)
  dispose()
  assert.equal(tools.definitions, original)
})
