import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (n) => readFileSync(join(ROOT, n), 'utf8')
test('manifest: client bundle', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@stratum/spiral-beacons')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
})
test('client: local-only beacons, timeline, jump and types', () => {
  const c = read('client.js')
  assert.match(c, /conversation\.session\.header\.actions/)
  assert.match(c, /localStorage/)
  for (const s of ['data-message-id', 'scrollIntoView', 'Предыдущий', 'Следующий', 'Переименовать', 'Удалить', 'Хроношкала', 'checkpoint', 'question', 'decision', 'error', 'resetStore', 'orderOf', 'maxLength', 'Не нашёл сообщение', 'Продолжить отсюда', 'typeFilter', 'stratum-beacons-last', 'loadSessions', 'Сессии (', 'эта сессия']) assert.ok(c.includes(s), s)
  for (const b of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'eval(', 'new Function']) assert.ok(!c.includes(b), b)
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
    const React = { createElement: () => null, useEffect: () => {}, useRef: () => ({ current: null }), useState: (v) => [v, () => {}] }
    const plugin = loaded.factory(() => React)
    const calls = []
    plugin.apply({ slots: { inject: (_n, cb) => cb(), register: (meta, component) => calls.push({ meta, component }) } })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].meta.id, 'stratum-spiral-beacons')
    assert.equal(typeof calls[0].component, 'function')
  } finally { globalThis.window = previous }
})
