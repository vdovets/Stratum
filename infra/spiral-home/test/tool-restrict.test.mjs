import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFilter, apply } from '../presets/tool-restrict/index.js'

const fakeCtx = () => {
  const calls = []
  const effects = []
  return {
    calls, effects,
    tools: { restrict(filter) { calls.push(filter); return () => calls.push({ disposed: filter }) } },
    effect(fn, label) { const cleanup = fn(); effects.push({ cleanup, label }); return cleanup },
  }
}

test('buildFilter: пустой конфиг → no-op; allow/deny нормализуются', () => {
  assert.equal(buildFilter({}), undefined)
  assert.deepEqual(buildFilter({ allow: [] }), { allow: [] })
  assert.deepEqual(buildFilter({ allow: ['bash', 'read'] }), { allow: ['bash', 'read'] })
  assert.deepEqual(buildFilter({ allow: ['bash'], deny: ['bash'] }), { allow: ['bash'], deny: ['bash'] })
})

test('apply: вызывает tools.restrict через ctx.effect и снимает по остановке', () => {
  const ctx = fakeCtx()
  apply(ctx, { allow: ['bash', 'read'] })
  assert.deepEqual(ctx.calls[0], { allow: ['bash', 'read'] })
  assert.equal(ctx.effects.length, 1)
  assert.equal(ctx.effects[0].label, 'stratum-tool-restrict')
  ctx.effects[0].cleanup()
  assert.equal(ctx.calls.length, 2)
  assert.deepEqual(ctx.calls[1], { disposed: { allow: ['bash', 'read'] } })
})

test('apply: пустой конфиг не трогает tools', () => {
  const ctx = fakeCtx()
  apply(ctx, {})
  assert.equal(ctx.calls.length, 0)
})

test('apply: явный пустой allow запрещает глобальные инструменты', () => {
  const ctx = fakeCtx()
  apply(ctx, { allow: [] })
  assert.deepEqual(ctx.calls[0], { allow: [] })
})
