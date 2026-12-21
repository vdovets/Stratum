import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  apply,
  extractTierTexts,
  loadTierTexts,
  readOverrides,
  resolveSessionMode,
  setOverride,
} from '../index.js'

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'genui-session-'))
}

function fakeCtx() {
  const handlers = new Map()
  const routes = []
  const ctx = {
    on: (event, fn, opts) => { handlers.set(event, { fn, opts }) },
    effect: (fn) => { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {} },
    connection: { fetch: { register: (route) => { routes.push(route); return () => {} } } },
    systemPrompt: {},
    logger: { info() {}, warn() {}, debug() {} },
  }
  return { ctx, handlers, routes }
}

const assembly = () => ({
  sections: [
    { name: 'harness:identity', order: 0, text: 'You are an AI agent' },
    { name: 'genui:cards', order: 80, text: 'GLOBAL-GENUI' },
  ],
  contexts: [],
})

test('setOverride: подтверждение, валидация, запись и аудит; inherit удаляет', () => {
  const root = tempRoot()
  assert.equal(setOverride({ root, sessionId: 's1', mode: 'mini' }).status, 400)
  assert.equal(setOverride({ root, sessionId: 'bad id', mode: 'mini', confirm: true }).status, 400)
  assert.equal(setOverride({ root, sessionId: 's1', mode: 'huge', confirm: true }).status, 400)
  const r = setOverride({ root, sessionId: 's1', mode: 'mini', confirm: true, now: new Date('2026-12-21T15:00:00Z') })
  assert.equal(r.status, 200)
  assert.equal(r.body.from, 'inherit')
  assert.deepEqual(Object.keys(readOverrides(root)), ['s1'])
  assert.equal(readOverrides(root).s1.mode, 'mini')
  const audit = readFileSync(join(root, 'var', 'spiral', 'genui-sessions.jsonl'), 'utf8').trim().split('\n')
  assert.equal(audit.length, 1)
  assert.deepEqual(JSON.parse(audit[0]), { ts: '2026-12-21T15:00:00.000Z', sessionId: 's1', from: 'inherit', to: 'mini', source: 'spiral-ui' })
  const off = setOverride({ root, sessionId: 's1', mode: 'off', confirm: true })
  assert.equal(off.body.from, 'mini')
  assert.equal(readOverrides(root).s1.mode, 'off')
  const reset = setOverride({ root, sessionId: 's1', mode: 'inherit', confirm: true })
  assert.equal(reset.body.from, 'off')
  assert.deepEqual(readOverrides(root), {})
})

test('extractTierTexts: вызывает apply с фиктивным ctx и берёт текст секции по тиру', () => {
  const fakeModule = {
    apply(ctx, config) {
      if (config.promptMode === 'off') return
      ctx.systemPrompt.section({ name: config.sectionName, order: config.sectionOrder, text: `TEXT-${config.promptMode}` })
    },
  }
  const texts = extractTierTexts(fakeModule, 'genui:cards')
  assert.deepEqual(texts, { mini: 'TEXT-mini', standard: 'TEXT-standard', plus: 'TEXT-plus' })
  assert.throws(() => extractTierTexts({}, 'genui:cards'), /no apply/)
  assert.throws(() => extractTierTexts({ apply: () => {} }, 'genui:cards'), /missing/)
})

test('loadTierTexts: config.tierTexts и настоящий dsh-genui, если установлен', async () => {
  const injected = await loadTierTexts({ tierTexts: { mini: 'm', standard: 's', plus: 'p' } })
  assert.deepEqual(injected, { mini: 'm', standard: 's', plus: 'p' })
  const real = '/root/.dsh/profiles/web/node_modules/dsh-genui/lib/index.js'
  if (existsSync(real)) {
    const texts = await loadTierTexts({ genuiModulePath: real })
    assert.ok(texts.mini.length > 1000)
    assert.ok(texts.standard.length > texts.mini.length - 1)
    assert.ok(texts.plus.length > 1000)
    assert.match(texts.standard, /КРАСНОЕ ОКНО|Требования|schemaJson|schemaJSON/i)
  }
})

test('hook system-prompt/assemble: Off убирает секцию, Mini/Standard/Plus подменяют текст только своей сессии', async () => {
  const root = tempRoot()
  const { ctx, handlers } = fakeCtx()
  apply(ctx, { root, tierTexts: { mini: 'MINI', standard: 'STANDARD', plus: 'PLUS' } })
  const hook = handlers.get('system-prompt/assemble')
  assert.ok(hook && typeof hook.fn === 'function')
  const run = (session, sections = assembly().sections) => hook.fn(
    { ...assembly(), sections },
    { agent: session ? { session } : undefined },
    async () => ({ ...assembly(), sections }),
  )

  const session = { id: 's1', header: { id: 's1' } }
  assert.equal((await run(session)).sections.find((s) => s.name === 'genui:cards').text, 'GLOBAL-GENUI')
  setOverride({ root, sessionId: 's1', mode: 'off', confirm: true })
  assert.equal((await run(session)).sections.some((s) => s.name === 'genui:cards'), false)
  setOverride({ root, sessionId: 's1', mode: 'mini', confirm: true })
  assert.equal((await run(session)).sections.find((s) => s.name === 'genui:cards').text, 'MINI')
  setOverride({ root, sessionId: 's1', mode: 'standard', confirm: true })
  assert.equal((await run(session)).sections.find((s) => s.name === 'genui:cards').text, 'STANDARD')
  setOverride({ root, sessionId: 's1', mode: 'plus', confirm: true })
  assert.equal((await run(session)).sections.find((s) => s.name === 'genui:cards').text, 'PLUS')

  // другая сессия не затронута
  const other = { id: 's2', header: { id: 's2' } }
  assert.equal((await run(other)).sections.find((s) => s.name === 'genui:cards').text, 'GLOBAL-GENUI')
  // субагент наследует тир родителя
  const child = { id: 's3', header: { id: 's3', parentSession: 's1' } }
  assert.equal((await run(child)).sections.find((s) => s.name === 'genui:cards').text, 'PLUS')
  // без секции — без изменений; без сессии — без изменений
  const noSection = await run(session, [{ name: 'harness:identity', order: 0, text: 'x' }])
  assert.equal(noSection.sections.length, 1)
  const noSession = await hook.fn({ ...assembly() }, {}, async () => assembly())
  assert.equal(noSession.sections.find((s) => s.name === 'genui:cards').text, 'GLOBAL-GENUI')
})

test('маршруты state/set: подтверждение и состояние сессии', async () => {
  const root = tempRoot()
  const { ctx, routes } = fakeCtx()
  apply(ctx, { root, tierTexts: { mini: 'm', standard: 's', plus: 'p' } })
  const state = routes.find((r) => r.path === '/api/stratum-genui-session/state')
  const set = routes.find((r) => r.path === '/api/stratum-genui-session/set')
  assert.ok(state && set)
  let res = await state.fetch(new Request('http://localhost/api/stratum-genui-session/state?session=s1'))
  let body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.session.mode, 'inherit')
  assert.deepEqual(body.modes, ['off', 'mini', 'standard', 'plus'])
  res = await set.fetch(new Request('http://localhost/api/stratum-genui-session/set', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 's1', mode: 'off' }),
  }))
  assert.equal(res.status, 400)
  assert.equal((await res.json()).error, 'confirm-required')
  res = await set.fetch(new Request('http://localhost/api/stratum-genui-session/set', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 's1', mode: 'off', confirm: true }),
  }))
  assert.equal(res.status, 200)
  body = await res.json()
  assert.equal(body.mode, 'off')
  assert.equal(resolveSessionMode(root, { id: 's1', header: { id: 's1' } }), 'off')
  res = await state.fetch(new Request('http://localhost/api/stratum-genui-session/state?session=s1'))
  assert.equal((await res.json()).session.mode, 'off')
})
