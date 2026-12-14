import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')

test('manifest: client bundle and empty host', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@stratum/spiral-notes')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
  assert.match(read('cordis.patch.yml'), /stratum-spiral-notes/)
})

test('client is local-only and stores note fields', () => {
  const client = read('client.js')
  assert.match(client, /conversation\.session\.header\.actions/)
  assert.match(client, /localStorage/)
  assert.match(client, /redact/)
  for (const field of ['quote', 'comment', 'tag', 'anchor', 'sessionId', 'createdAt', 'readNotes', 'isNote']) assert.ok(client.includes(field), field)
  assert.match(client, /aria-expanded/)
  assert.match(client, /data-message-id/)
  assert.match(client, /Escape/)
  assert.match(client, /crypto\.randomUUID/)
  assert.match(client, /resetStore/)
  assert.match(client, /triggerRef/)
  assert.match(client, /Некоторые заметки повреждены/)
  assert.match(client, /typeof value\.quote === 'string'/)
  assert.match(client, /не перезаписываю/)
  for (const banned of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'eval(', 'new Function']) assert.ok(!client.includes(banned), banned)
})

test('client module is syntactically valid', () => {
  const r = spawnSync(process.execPath, ['--check', join(ROOT, 'client.js')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
})

test('client factory registers header action', async () => {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (m) => { loaded = m } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now())
    const React = { createElement: () => null, useEffect: () => {}, useMemo: () => [], useRef: () => ({ current: null }), useState: (v) => [v, () => {}] }
    const plugin = loaded.factory((name) => { assert.equal(name, 'react'); return React })
    const calls = []
    const ctx = { slots: { inject: (_n, cb) => cb(), register: (meta, component) => calls.push({ meta, component }) } }
    plugin.apply(ctx)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].meta.name, 'conversation.session.header.actions')
    assert.equal(calls[0].meta.id, 'stratum-spiral-notes')
    assert.equal(typeof calls[0].component, 'function')
  } finally { globalThis.window = previous }
})
