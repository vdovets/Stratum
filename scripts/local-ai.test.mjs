import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPayload } from './local-ai.mjs'

test('buildPayload: модель, лимит и обрезка длинного входа', () => {
  const p = buildPayload('x'.repeat(20000), { numPredict: 50 })
  assert.equal(p.model, 'qwen2.5:1.5b-instruct')
  assert.equal(p.stream, false)
  assert.equal(p.options.num_predict, 50)
  assert.equal(p.messages[1].content.length, 12000)
  assert.ok(p.messages[0].role === 'system')
})
