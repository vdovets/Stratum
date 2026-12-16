import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFilter, apply } from '../presets/tool-restrict/index.js'

const fakeCtx = () => {
  const calls = []; const handlers = {}
  return {
    calls, handlers,
    tools: { restrict(filter) { calls.push(filter); return () => calls.push({ disposed: filter }) } },
    on(ev, fn) { handlers[ev] = fn },
  }
}

test('buildFilter: пустой конфиг → no-op; allow/deny нормализуются', () => {
  assert.equal(buildFilter({}), undefined)
  assert.deepEqual(buildFilter({ allow: [] }), { allow: [] })
  assert.deepEqual(buildFilter({ allow: ['bash', 'read'] }), { allow: ['bash', 'read'] })
  assert.deepEqual(buildFilter({ allow: ['bash'], deny: ['bash'] }), { allow: ['bash'], deny: ['bash'] })
})

test('apply: вызывает tools.restrict и снимает по dispose', () => {
  const ctx = fakeCtx()
  apply(ctx, { allow: ['bash', 'read'] })
  assert.deepEqual(ctx.calls[0], { allow: ['bash', 'read'] })
  assert.equal(typeof ctx.handlers.dispose, 'function')
  ctx.handlers.dispose()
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
