/**
 * Client half registration smoke test: bridge component goes into the unique
 * `shell.overlay` id, the context menu contribution uses target `session`
 * and its own id/order.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

let loadSeq = 0

async function loadPlugin() {
  const loads = []
  globalThis.window = {
    __ModuleLoader__: { load: definition => loads.push(definition) },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  }
  globalThis.MutationObserver = class { observe() {} disconnect() {} }
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ dataset: {}, style: {}, appendChild() {}, addEventListener() {}, setAttribute() {}, set textContent(v) {}, get textContent() { return '' }, innerHTML: '' }),
    head: { appendChild() {} },
    body: { appendChild() {} },
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  globalThis.fetch = async () => ({ json: async () => ({ ok: true, folders: [], assignments: {} }) })

  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1)
  const slots = []
  const menus = []
  const ctx = {
    slots: {
      inject(name, register) { register() },
      register(options, component) { slots.push({ options, component }); return () => {} },
    },
    effect(fn) { const off = fn(); return typeof off === 'function' ? off : () => {} },
    get(name) {
      if (name === 'contextMenus') return { register(contribution, label) { menus.push({ contribution, label }); return () => {} } }
      if (name === 'uiWorkspace') return { openSession() {} }
      return undefined
    },
  }
  const fakeReact = { createElement: () => null, useEffect: () => {} }
  const plugin = loads[0].factory(id => {
    if (id === 'react') return fakeReact
    throw new Error('unexpected require: ' + id)
  })
  plugin.apply(ctx)
  return { definition: loads[0], plugin, slots, menus }
}

test('declares and registers its bridge in shell.overlay with its own id', async () => {
  const { definition, plugin, slots } = await loadPlugin()
  assert.equal(definition.id, '@stratum/session-folders')
  assert.ok(plugin.inject.includes('slots'))
  const bridge = slots.find(item => item.options.name === 'shell.overlay')
  assert.ok(bridge, 'no shell.overlay registration')
  assert.equal(bridge.options.id, 'stratum-session-folders-bridge')
})

test('context menu contribution targets sessions with its own id', async () => {
  const { menus } = await loadPlugin()
  const menu = menus.find(item => item.contribution.id === 'stratum-session-folders.move')
  assert.ok(menu, 'no context menu contribution')
  assert.equal(menu.contribution.target, 'session')
  assert.equal(typeof menu.contribution.resolve, 'function')
  assert.equal(typeof menu.contribution.order, 'number')
})

test('client.js has no host package value imports', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(!/require\(['"]@deepseek-ai\//.test(source), 'client must not require host packages')
})

test('client source: exact openWorkspace id, stale pending cleared, retry and cleanup', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(source, /uiWorkspace\.openWorkspace\(folder\.workspaceId, \(sessionId\)/)
  assert.match(source, /PENDING_TTL_MS = 20 \* 1000/)
  assert.ok(!/30 \* 60 \* 1000/.test(source), 'old 30-minute pending window must be gone')
  assert.match(source, /item\.workspaceId !== folder\.workspaceId/, 'old pending for this workspace must be cleared')
  assert.match(source, /assignSessionWithRetry\(sessionId, folder\.id\)/, 'exact assign must retry on failure')
  assert.match(source, /window\.clearInterval\(pendingTimer\)/, 'pending timer must be cleared on dispose')
  assert.match(source, /if \(!uiWorkspace\) return/)
})


test('folder visibility is registry-owned and never hides an unshown row', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(source, /state\.workspaces\.find\(item => Array\.isArray\(item\.sessionIds\) && item\.sessionIds\.includes\(sessionId\)\)/)
  assert.match(source, /function folderShowsSession\(folder, sessionId\)/)
  assert.ok(!/owner && owner\.workspaceId !== folder\.workspaceId/.test(source))
  assert.match(source, /if \(workspaceId === undefined\) return \[\]/)
})
