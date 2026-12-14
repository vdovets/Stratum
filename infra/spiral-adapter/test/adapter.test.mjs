import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdapter, isSupportedDsh, SUPPORTED_DSH } from '../index.js'

function fakeHost(overrides = {}) {
  return {
    version: async () => ({ cli: '0.2.2-rc.5', profile: 'web', channel: 'web' }),
    plugins: {
      install: async (spec) => ({ entryId: spec.path, version: '0.1.0', applied: true }),
      enable: async (entryId) => ({ entryId, enabled: true, fiberPhase: 'active' }),
      disable: async (entryId) => ({ entryId, enabled: false, fiberPhase: null }),
      remove: async (entryId) => ({ entryId, applied: true }),
      snapshot: async () => ({ id: 's1', entries: [] }),
      rollback: async () => ({ entryId: 's1', enabled: true, fiberPhase: 'active' }),
      list: async () => [],
    },
    events: { subscribe: () => () => {} },
    approvals: { ask: async () => 'allowed-once' },
    credentials: { describe: async (ref) => ({ configured: true, source: ref, writable: false }) },
    hotReload: { enabled: false },
    headless: { run: async () => ({ ok: true, exitCode: 0, output: '' }) },
    ...overrides,
  }
}

test('version exposes cli/profile/channel and desktop defaults to unverified', async () => {
  const a = createAdapter(fakeHost())
  assert.equal(a.contractVersion, 1)
  assert.deepEqual(await a.version(), { cli: '0.2.2-rc.5', profile: 'web', channel: 'web', desktop: 'unverified', status: 'supported' })
  const old = createAdapter(fakeHost({ version: async () => ({ cli: '0.3.0', profile: 'web', channel: 'web' }) }))
  assert.equal((await old.version()).status, 'unverified')
  assert.equal(isSupportedDsh(SUPPORTED_DSH), true)
  assert.equal(isSupportedDsh('0.3.0'), false)
})

test('plugins delegate all seven operations', async () => {
  const a = createAdapter(fakeHost())
  assert.equal((await a.plugins.install({ path: '/p' })).applied, true)
  assert.equal((await a.plugins.enable('x')).fiberPhase, 'active')
  assert.equal((await a.plugins.disable('x')).enabled, false)
  assert.equal((await a.plugins.remove('x')).applied, true)
  assert.equal((await a.plugins.snapshot()).id, 's1')
  assert.equal((await a.plugins.rollback({ id: 's1' })).enabled, true)
  assert.deepEqual(await a.plugins.list(), [])
})

test('events require a handler and return a disposer', () => {
  const a = createAdapter(fakeHost())
  assert.throws(() => a.events.subscribe('session/event', null), /handler required/)
  const dispose = a.events.subscribe('session/event', () => {})
  assert.equal(typeof dispose, 'function')
  assert.equal(typeof a.approvals.ask, 'function')
  assert.equal(typeof a.credentials.describe, 'function')
  assert.equal(a.hotReload.enabled, false)
})

test('session/event handlers are queued and listener errors are isolated', async () => {
  let wrapped
  const host = fakeHost({ events: { subscribe: (_name, handler) => { wrapped = handler; return () => {} } } })
  const a = createAdapter(host)
  let ran = 0
  a.events.subscribe('session/event', () => { ran++; throw new Error('boom') })
  wrapped({ type: 'session/event' })
  assert.equal(ran, 0)
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(ran, 1)
})

test('credentials and headless pass through without reading values', async () => {
  const a = createAdapter(fakeHost())
  assert.deepEqual(await a.credentials.describe('tags'), { configured: true, source: 'tags', writable: false })
  assert.deepEqual(await a.headless.run('task'), { ok: true, exitCode: 0, output: '' })
})

test('event disposer removes a handler; resubscribe keeps exactly one', async () => {
  let handlers = []
  const host = fakeHost({ events: { subscribe: (_name, handler) => { handlers.push(handler); return () => { handlers = handlers.filter((h) => h !== handler) } } } })
  const a = createAdapter(host)
  let count = 0
  const dispose = a.events.subscribe('session/event', () => { count++ })
  handlers[0]({})
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(count, 1)
  dispose()
  assert.equal(handlers.length, 0)
  a.events.subscribe('session/event', () => { count++ })
  assert.equal(handlers.length, 1)
  handlers[0]({})
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(count, 2)
})
