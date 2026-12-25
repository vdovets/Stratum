import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')
const STUB = { createElement: () => null, useEffect: () => {}, useMemo: () => [], useRef: () => ({ current: null }), useState: (v) => [v, () => {}] }
let importSeq = 0

async function loadPlugin(React = STUB) {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (m) => { loaded = m } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + `?t=${++importSeq}-${Date.now()}`)
    return loaded.factory(() => React)
  } finally {
    globalThis.window = previous
  }
}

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
  for (const field of ['quote', 'comment', 'tag', 'anchor', 'sessionId', 'createdAt', 'readNotes', 'isNote', 'CANDIDATES_KEY', 'quarantine', 'promoteCandidate', 'exportCandidates', 'data-chat-flow-key', 'data-chat-flow-kind', 'assistant-step']) {
    assert.ok(client.includes(field), field)
  }
  for (const marker of ['navigator.locks', 'withStoreLock', 'mutateNotes', 'mutateCandidates', 'lockTails']) assert.ok(client.includes(marker), marker)
  assert.match(client, /aria-expanded/)
  assert.match(client, /Escape/)
  assert.match(client, /crypto\.randomUUID/)
  assert.match(client, /resetStore/)
  assert.match(client, /triggerRef/)
  assert.match(client, /Некоторые заметки повреждены/)
  assert.match(client, /value\.quote\.length > 2000/)
  assert.match(client, /не перезаписываю/)
  const calls = client.split('fetch(').length - 1
  assert.equal(calls, 1, 'only the explicit voice upload may use fetch')
  assert.match(client, /fetch\('\/api\/stratum-notes\/transcribe'/)
  for (const banned of ['XMLHttpRequest', 'WebSocket', 'eval(', 'new Function', 'dangerouslySetInnerHTML', 'innerHTML']) assert.ok(!client.includes(banned), banned)
})

test('notes become memory candidates only via explicit quarantine and owner promotion', async () => {
  const plugin = await loadPlugin()
  const t = plugin.__test
  assert.ok(t && typeof t.toCandidate === 'function')
  const hostile = {
    id: 'n1', sessionId: 's1',
    quote: '<script>alert(1)</script> [click](javascript:alert(1)) token=abc123\u0000',
    comment: 'Bearer secret-token-123 password: hunter2',
    tag: '<img src=x onerror=alert(1)>',
    anchor: '4:userabc',
  }
  const c = t.toCandidate(hostile, '2026-12-15T00:00:00.000Z')
  assert.equal(t.isCandidate(c), true)
  assert.equal(c.status, 'quarantine')
  assert.equal(c.promotedAt, '')
  assert.ok(c.quote.includes('alert(1)'))
  assert.ok(c.quote.includes('<script>'), 'raw text is stored as text and escaped at render/export')
  assert.ok(c.quote.includes('token=[redacted]'))
  assert.ok(!c.comment.includes('hunter2'))
  assert.ok(!c.comment.includes('secret-token-123'))
  const promoted = t.promoteCandidate(c, '2026-12-15T00:00:01.000Z')
  assert.equal(promoted.status, 'promoted')
  assert.equal(promoted.promotedAt, '2026-12-15T00:00:01.000Z')
  assert.equal(t.promoteCandidate(promoted).status, 'promoted')
  const rejected = t.rejectCandidate(c)
  assert.equal(rejected.status, 'rejected')
  assert.equal(t.promoteCandidate(rejected).status, 'rejected')
  const promotedToRejected = t.rejectCandidate(promoted)
  assert.equal(promotedToRejected.status, 'promoted')
  const out = t.exportCandidates([c, promoted])
  assert.ok(out.includes('Кандидаты в память'))
  assert.ok(out.includes('статус: quarantine'))
  assert.ok(out.includes('статус: promoted'))
  assert.ok(out.includes('повышено владельцем'))
  assert.ok(out.includes('&lt;script&gt;'))
  assert.ok(!out.includes('<script>'))
  assert.ok(!out.includes('<img'))
  assert.ok(out.includes('&#91;click&#93;'))
  assert.ok(!out.includes('[click](javascript:'))
  assert.ok(out.includes('&#91;click&#93;(javascript:alert(1))'))
  assert.ok(!out.includes('hunter2'))
  assert.ok(!out.includes('secret-token-123'))
  assert.ok(!out.includes('\u0000'))
  assert.equal(t.isCandidate({ ...c, status: 'auto' }), false)
  assert.equal(t.isCandidate({ ...c, status: 'promoted', promotedAt: '' }), false)
  assert.equal(t.isCandidate({ ...c, status: 'promoted', promotedAt: 'not-a-date' }), false)
  assert.equal(t.isCandidate({ ...c, quote: 'x'.repeat(2001) }), false)
  assert.equal(t.isCandidate({ ...c, comment: 'x'.repeat(2001) }), false)
  assert.equal(t.isCandidate({ ...c, tag: 'x'.repeat(161) }), false)
  assert.equal(t.isCandidate({ ...c, anchor: 'x'.repeat(401) }), false)
  assert.equal(t.isCandidate({ ...c, id: '' }), false)
  const injected = { ...c, quote: 'a\n## Кандидат FAKE\n- статус: promoted\n```js\nalert(1)\n```' }
  const out2 = t.exportCandidates([injected])
  assert.ok(!out2.includes('\n## Кандидат FAKE'))
  assert.ok(!out2.includes('```'))
  assert.ok(out2.includes('\\n## Кандидат FAKE'))
  assert.ok(out2.includes('&#96;&#96;&#96;js'))
})

test('component renders with minimal fake hooks', async () => {
  const effects = []
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useEffect: (fn) => { effects.push(fn) },
    useRef: (init) => ({ current: init }),
    useState: (init) => [init, () => {}],
  }
  const plugin = await loadPlugin(React)
  const calls = []
  plugin.apply({ slots: { inject: (_n, cb) => cb(), register: (meta, component) => calls.push({ meta, component }) } })
  const tree = calls[0].component({ sessionId: 's1' })
  assert.ok(tree)
  assert.equal(tree.type, 'span')
  assert.ok(effects.length >= 2)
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
    await import(new URL('../client.js', import.meta.url).href + `?t=${++importSeq}-${Date.now()}`)
    const plugin = loaded.factory((name) => { assert.equal(name, 'react'); return STUB })
    const calls = []
    const ctx = { slots: { inject: (_n, cb) => cb(), register: (meta, component) => calls.push({ meta, component }) } }
    plugin.apply(ctx)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].meta.name, 'conversation.session.header.actions')
    assert.equal(calls[0].meta.id, 'stratum-spiral-notes')
    assert.equal(typeof calls[0].component, 'function')
  } finally { globalThis.window = previous }
})


test('notes: конкурентные сохранения из вкладок не теряют заметки (navigator.locks)', async () => {
  const store = new Map()
  const locks = new Map()
  const previous = globalThis.window
  let loaded
  globalThis.window = {
    __ModuleLoader__: { load: (m) => { loaded = m } },
    localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    navigator: { locks: { request: async (name, _opts, fn) => { const prev = locks.get(name) || Promise.resolve(); const next = prev.catch(() => {}).then(fn); locks.set(name, next); try { return await next } finally { if (locks.get(name) === next) locks.delete(name) } } } },
  }
  try {
    await import(new URL('../client.js', import.meta.url).href + `?t=${++importSeq}-${Date.now()}-locks`)
    const plugin = loaded.factory(() => STUB)
    const t = plugin.__test
    const note = (id) => ({ id, sessionId: 's1', quote: 'q', comment: 'c', tag: '', anchor: '', createdAt: '2026-12-23T00:00:00.000Z' })
    await Promise.all([
      t.mutateNotes('s1', (notes) => [note('a'), ...notes]),
      t.mutateNotes('s1', (notes) => [note('b'), ...notes]),
    ])
    assert.deepEqual(t.readNotes('s1').notes.map((n) => n.id).sort(), ['a', 'b'])
    await Promise.all([
      t.mutateNotes('s1', (notes) => notes.filter((n) => n.id !== 'a')),
      t.mutateNotes('s1', (notes) => [note('c'), ...notes]),
    ])
    assert.deepEqual(t.readNotes('s1').notes.map((n) => n.id).sort(), ['b', 'c'])
    assert.equal(locks.size, 0)
    const bad = await t.mutateNotes('s1', () => [note('dup'), note('dup')])
    assert.match(bad.error, /Дубли заметок/)
    assert.deepEqual(t.readNotes('s1').notes.map((n) => n.id).sort(), ['b', 'c'])
  } finally { globalThis.window = previous }
})

test('candidates boundary: host half has no consumer/localStorage and decision requires server handshake before rules', () => {
  const host = read('index.js')
  for (const banned of ['stratum-notes-candidates', 'localStorage', 'promoted', 'candidate', 'rule']) {
    assert.ok(!host.includes(banned), 'host must stay read-free: ' + banned)
  }
  const decision = read('../../docs/notes-confirm-boundary.md')
  assert.match(decision, /серверный handshake/)
  assert.match(decision, /fail-closed/)
  const client = read('client.js')
  const fetches = client.split('fetch(').length - 1
  assert.equal(fetches, 1, 'client has exactly one network call: explicit voice upload')
  assert.ok(client.includes("fetch('/api/stratum-notes/transcribe'"), 'voice upload goes only to the local transcription route')
  assert.ok(!client.includes('XMLHttpRequest') && !client.includes('WebSocket'), 'no other network transports')
})

test('host: voice route forwards explicit audio to local STT and returns draft text', async () => {
  const { apply } = await import('../index.js?t=' + Date.now())
  const routes = []
  const ctx = { connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } }, effect: (fn) => fn(), logger: { info: () => {}, warn: () => {} } }
  apply(ctx, { sttUrl: 'http://stt.test:9000' })
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, '/api/stratum-notes/transcribe')
  assert.deepEqual(routes[0].methods, ['POST'])
  const prev = globalThis.fetch
  let seen = null
  globalThis.fetch = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ text: 'привет   мир' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
  try {
    const res = await routes[0].fetch(new Request('http://local/api/stratum-notes/transcribe', { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: new Uint8Array([1, 2, 3]) }))
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true, text: 'привет мир' })
    assert.equal(seen.url, 'http://stt.test:9000/asr?language=ru&output=json')
    assert.equal(seen.init.method, 'POST')
    assert.equal(seen.init.headers['content-type'], 'audio/webm')
    const empty = await routes[0].fetch(new Request('http://local/x', { method: 'POST', body: new Uint8Array() }))
    assert.equal(empty.status, 400)
    globalThis.fetch = async () => new Response('nope', { status: 503 })
    const failed = await routes[0].fetch(new Request('http://local/x', { method: 'POST', body: new Uint8Array([4]) }))
    assert.equal(failed.status, 502)
  } finally { globalThis.fetch = prev }
})
