import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFilter, apply, effectiveFilter } from '../presets/tool-restrict/index.js'

const fakePresetCtx = () => {
  const handlers = {}
  return {
    handlers,
    on(event, fn) { handlers[event] = fn; return () => delete handlers[event] },
  }
}

const fakeAgent = () => {
  const calls = []
  const effects = []
  return {
    calls, effects,
    ctx: {
      tools: { restrict(filter) { calls.push(filter); return () => calls.push({ disposed: filter }) } },
      effect(fn, label) { const cleanup = fn(); effects.push({ cleanup, label }); return cleanup },
    },
  }
}

test('buildFilter: пустой конфиг → no-op; allow/deny нормализуются', () => {
  assert.equal(buildFilter({}), undefined)
  assert.deepEqual(buildFilter({ allow: [] }), { allow: [] })
  assert.deepEqual(buildFilter({ allow: ['bash', 'read'] }), { allow: ['bash', 'read'] })
  assert.deepEqual(buildFilter({ allow: ['bash'], deny: ['bash'] }), { allow: ['bash'], deny: ['bash'] })
})

test('apply: на agent/created вешает restrict в agent.ctx через effect и снимает по остановке', () => {
  const ctx = fakePresetCtx()
  apply(ctx, { allow: ['bash', 'read'] })
  assert.equal(typeof ctx.handlers['agent/created'], 'function')
  const agent = fakeAgent()
  ctx.handlers['agent/created']({ agent })
  assert.deepEqual(agent.calls[0], { allow: ['bash', 'read'] })
  assert.equal(agent.effects.length, 1)
  assert.equal(agent.effects[0].label, 'stratum-tool-restrict')
  agent.effects[0].cleanup()
  assert.equal(agent.calls.length, 2)
  assert.deepEqual(agent.calls[1], { disposed: { allow: ['bash', 'read'] } })
})

test('apply: пустой конфиг не подписывается на agent/created', () => {
  const ctx = fakePresetCtx()
  apply(ctx, {})
  assert.equal(ctx.handlers['agent/created'], undefined)
})

test('apply: restrict не вызывается в preset-ctx (только в agent.ctx)', () => {
  const ctx = fakePresetCtx()
  apply(ctx, { allow: [] })
  assert.equal(ctx.tools, undefined)
  const agent = fakeAgent()
  ctx.handlers['agent/created']({ agent })
  assert.deepEqual(agent.calls[0], { allow: [] })
})

test('apply: без ctx.tools у агента — ошибка fail-closed', () => {
  const ctx = fakePresetCtx()
  apply(ctx, { allow: ['bash'] })
  assert.throws(() => ctx.handlers['agent/created']({ agent: {} }), /ctx\.tools/)
})


test('effectiveFilter: без глобального tool_search имя убирается из allow', () => {
  const tools = { get() { return undefined } }
  assert.deepEqual(effectiveFilter(tools, { allow: ['bash', 'tool_search'] }), { allow: ['bash'] })
  const withSearch = { get(name) { return name === 'tool_search' ? { name } : undefined } }
  assert.deepEqual(effectiveFilter(withSearch, { allow: ['bash', 'tool_search'] }), { allow: ['bash', 'tool_search'] })
  assert.deepEqual(effectiveFilter(withSearch, { deny: ['x'] }), { deny: ['x'] })
})

test('apply: без tool_search в профиле restrict получает allow без него', () => {
  const ctx = fakePresetCtx()
  apply(ctx, { allow: ['bash', 'tool_search'] })
  const agent = fakeAgent()
  agent.ctx.tools.get = () => undefined
  ctx.handlers['agent/created']({ agent })
  assert.deepEqual(agent.calls[0], { allow: ['bash'] })
})
