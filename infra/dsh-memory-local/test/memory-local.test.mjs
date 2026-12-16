import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TOOL_NAME,
  apply,
  buildMemorySearchDefinition,
  runMemorySearch,
  safeEnv,
} from '../index.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..', '..', '..')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'memory-local-'))
  mkdirSync(join(root, 'scripts'), { recursive: true })
  mkdirSync(join(root, 'docs'), { recursive: true })
  copyFileSync(join(REPO, 'scripts', 'memory.mjs'), join(root, 'scripts', 'memory.mjs'))
  writeFileSync(join(root, 'docs', 'alpha.md'), '# Бэкапы restic\n\nБэкапы restic идут на Яндекс Диск.\n')
  writeFileSync(join(root, 'docs', 'beta.md'), '# Другое\n\nздесь нет совпадений\n')
  return root
}

test('definition: один инструмент memory_search, схема и отрисовка', () => {
  const def = buildMemorySearchDefinition({ root: '/tmp/x' })
  assert.equal(def.name, TOOL_NAME)
  assert.equal(TOOL_NAME, 'memory_search')
  assert.deepEqual(def.parameters.required, ['query'])
  assert.equal(def.parameters.properties.limit.maximum, 10)
  assert.equal(def.isConcurrencySafe(), true)
  const rendered = def.output.render({ query: 'x' }, { ok: true, query: 'x', outcome: 'found', snapshot: { builtAt: 'now' }, fragments: [{ path: 'docs/a.md', line: 3, text: 'текст' }] })[0].text
  assert.match(rendered, /docs\/a\.md:3/)
  const empty = def.output.render({}, { ok: true, outcome: 'no_results', fragments: [] })[0].text
  assert.match(empty, /nothing found/)
  const failed = def.output.render({}, { ok: false, error: 'boom' })[0].text
  assert.match(failed, /boom/)
})

test('runMemorySearch: находит документ через scripts/memory.mjs и возвращает контракт', () => {
  const root = fixture()
  const r = runMemorySearch({ root, query: 'куда идут бэкапы restic', limit: 3 })
  assert.equal(r.ok, true, r.error)
  assert.equal(r.outcome, 'found')
  assert.equal(r.fragments[0].path, 'docs/alpha.md')
  assert.ok(r.fragments[0].line >= 1)
  assert.match(r.fragments[0].text, /restic/)
  assert.ok(r.snapshot.builtAt)
  const miss = runMemorySearch({ root, query: 'нетакогословавкорпусе', limit: 2 })
  assert.equal(miss.ok, true, miss.error)
  assert.equal(miss.outcome, 'no_results')
  assert.deepEqual(miss.fragments, [])
})

test('runMemorySearch: отказы — пустой/длинный запрос, нет скрипта', () => {
  const root = fixture()
  assert.equal(runMemorySearch({ root, query: '   ' }).ok, false)
  assert.equal(runMemorySearch({ root, query: 'x'.repeat(2001) }).ok, false)
  const noScript = runMemorySearch({ root: tmpdir(), query: 'маяк' })
  assert.equal(noScript.ok, false)
  assert.match(noScript.error, /memory script not found/)
})

test('safeEnv: только белый список переменных', () => {
  const env = safeEnv({ PATH: '/bin', HOME: '/root', GH_TOKEN: 'secret', OPENAI_API_KEY: 'secret2', DSH_HOME: '/root/.dsh' })
  assert.deepEqual(Object.keys(env).sort(), ['DSH_HOME', 'HOME', 'PATH'])
  assert.equal(env.GH_TOKEN, undefined)
})

test('apply: регистрирует инструмент через ctx.tools.register и снимает по cleanup', () => {
  const registered = []
  const cleanups = []
  const tools = {
    register(def) {
      registered.push(def)
      return () => cleanups.push('unregistered')
    },
  }
  const ctx = { tools, effect(fn) { cleanups.push(fn()) }, logger: null }
  apply(ctx, { root: fixture() })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, 'memory_search')
  assert.equal(typeof cleanups[0], 'function')
  cleanups[0]()
  assert.ok(cleanups.includes('unregistered'))
})

test('apply: без ctx.tools не падает, а предупреждает', () => {
  const warnings = []
  const ctx = { logger: { warn: (msg) => warnings.push(msg) } }
  apply(ctx, { root: '/tmp' })
  assert.match(warnings[0], /ctx\.tools/)
})
