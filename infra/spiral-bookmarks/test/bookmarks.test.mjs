import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')

test('manifest: bookmarks client bundle', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@stratum/spiral-bookmarks')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
  assert.match(read('cordis.patch.yml'), /stratum-spiral-bookmarks/)
  assert.match(read('index.js'), /stratum-spiral-bookmarks/)
})

test('client: local-only bookmarks, timeline, jump, types and resume context', () => {
  const c = read('client.js')
  assert.match(c, /conversation\.session\.header\.actions/)
  assert.match(c, /localStorage/)
  assert.match(c, /redact\(/)
  for (const s of [
    'data-message-id', 'scrollIntoView', 'Предыдущий', 'Следующий', 'Переименовать', 'Удалить',
    'Хроношкала закладок', 'Закладки', 'checkpoint', 'question', 'decision', 'error',
    'resetStore', 'orderOf', 'maxLength', 'Не нашёл сообщение', 'Продолжить отсюда',
    'typeFilter', 'stratum-bookmarks-last', 'loadSessions', 'Сессии (', 'эта сессия',
    "useProjection('goal')", "useProjection('todos')", 'goalProjection.goal.objective',
    'cleanPlan(todoProjection)', 'cleanFiles(files)', 'quote', 'normalizeContext',
    'Цель:', 'План:', 'Файлы:', 'Цитата:', 'Контекст возврата', 'Закладок пока нет.',
    'data-chat-node-key', 'data-chat-flow-kind', 'assistant-step', 'messageKeyOf', 'findMessage', 'messageQuote',
  ]) assert.ok(c.includes(s), s)
  assert.ok(!c.includes('Маяки'), 'UI text must use «Закладки», not «Маяки»')
  for (const b of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'eval(', 'new Function']) assert.ok(!c.includes(b), b)
})
test('auto-bookmark is opt-in and local only', () => {
  const c = read('client.js')
  for (const s of ['stratum-bookmarks-auto', 'useSession(', 'autoRunning', 'prevRunning', 'lastMessageElement', 'Авто-закладка после ответа', 'Авто-ответ', "=== '1'", 'toggleAuto']) assert.ok(c.includes(s), s)
  assert.match(c, /useState\(false\)/)
  assert.match(c, /prevRunning\.current/)
  assert.ok(c.includes('if (!auto || !was || autoRunning) return undefined'))
  assert.ok(c.includes("type: 'checkpoint'"))
  assert.ok(c.includes('auto: true'))
  assert.ok(c.includes('messageQuote(el)'))
  assert.ok(c.includes('data-chat-flow-key'))
  assert.ok(c.includes('data-chat-group-part="reasoning"'))
  assert.ok(c.includes("kind === 'assistant-step'"))
  assert.ok(c.includes('setTimeout('))
  for (const b of ['fetch(', 'XMLHttpRequest', 'WebSocket']) assert.ok(!c.includes(b), b)
})

test('client state setters are declared and auto state exists', () => {
  const c = read('client.js')
  assert.match(c, /const \[auto, setAuto\] = useState\(false\)/)
  const declared = new Set()
  for (const m of c.matchAll(/const \[(\w+), (set[A-Z]\w*)\] = useState\(/g)) {
    declared.add(m[1])
    declared.add(m[2])
  }
  for (const m of c.matchAll(/(?<![\w.])(set[A-Z]\w*)\s*\(/g)) {
    if (m[1] === 'setTimeout' || m[1] === 'setInterval') continue
    assert.ok(declared.has(m[1]), `undeclared setter: ${m[1]}`)
  }
})

test('component renders with minimal fake hooks', async () => {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (m) => { loaded = m } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now())
    const effects = []
    const React = {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useEffect: (fn) => { effects.push(fn) },
      useRef: (init) => ({ current: init }),
      useState: (init) => [init, () => {}],
    }
    const plugin = loaded.factory(() => React)
    const calls = []
    plugin.apply({ slots: { inject: (_n, cb) => cb(), register: (meta, component) => calls.push({ meta, component }) } })
    const tree = calls[0].component({
      sessionId: 's1',
      useSession: (sel) => sel({ running: false }),
      useProjection: () => undefined,
    })
    assert.ok(tree)
    assert.equal(tree.type, 'span')
    assert.ok(effects.length >= 3)
  } finally { globalThis.window = previous }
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
    assert.equal(calls[0].meta.name, 'conversation.session.header.actions')
    assert.equal(calls[0].meta.id, 'stratum-spiral-bookmarks')
    assert.equal(typeof calls[0].component, 'function')
  } finally { globalThis.window = previous }
})

test('shared redaction covers JWT, Basic, URL credentials and email', async () => {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (m) => { loaded = m } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now())
    const plugin = loaded.factory(() => ({ createElement: () => null, useEffect: () => {}, useRef: () => ({ current: null }), useState: (v) => [v, () => {}] }))
    const r = plugin.__test.redact
    assert.equal(r('Bearer abc.def'), 'Bearer [redacted]')
    assert.equal(r('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig'), '[redacted]')
    assert.equal(r('Authorization: Basic dXNlcjpwYXNz'), 'Authorization: Basic [redacted]')
    assert.equal(r('https://user:pass@example.test/path'), 'https://[redacted]@example.test/path')
    assert.equal(r('mail me@example.test'), 'mail [email]')
    assert.equal(r('password: secret123'), 'password: [redacted]')
  } finally { globalThis.window = previous }
})

test('last visit payload, openSession and redaction are behavioral', async () => {
  const previous = globalThis.window
  let loadedBookmarks
  let loadedNotes
  globalThis.window = { __ModuleLoader__: { load: (m) => { if (m.id === '@stratum/spiral-bookmarks') loadedBookmarks = m; if (m.id === '@stratum/spiral-notes') loadedNotes = m } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now())
    await import(new URL('../../spiral-notes/client.js', import.meta.url).href + '?t=' + Date.now())
    const React = { createElement: () => null, useEffect: () => {}, useRef: () => ({ current: null }), useState: (v) => [v, () => {}] }
    const bookmarks = loadedBookmarks.factory(() => React)
    const notes = loadedNotes.factory(() => React)
    const payload = bookmarks.__test.visitPayload({ messageId: 'm1', offset: 42, goal: { goal: { objective: 'цель' } }, todos: [{ content: 'делать', status: 'pending' }], now: '2026-12-16T00:00:00.000Z' })
    assert.equal(payload.bookmarkId, '')
    assert.equal(payload.label, 'Последний визит')
    assert.equal(payload.offset, 42)
    assert.equal(payload.context.goal, 'цель')
    assert.equal(payload.context.plan[0].content, 'делать')
    const opened = []
    assert.equal(bookmarks.__test.openSessionWith({ get: () => ({ openSession: (id) => opened.push(id) }) }, 's9'), true)
    assert.deepEqual(opened, ['s9'])
    assert.equal(bookmarks.__test.openSessionWith({ get: () => null }, 's9'), false)
    const vectors = ['Bearer abc.def', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', 'Authorization: Basic dXNlcjpwYXNz', 'https://user:pass@example.test/path', 'password: secret123', 'mail me@example.test', 'sk-abcdefgh.xyz']
    for (const v of vectors) assert.equal(bookmarks.__test.redact(v), notes.__test.redact(v), v)
  } finally { globalThis.window = previous }
})
