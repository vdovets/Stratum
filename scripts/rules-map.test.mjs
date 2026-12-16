import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate, parseAgents } from './rules-map.mjs'

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'rules-map.mjs')
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('rules-map: реестр целый, пути документов и проверок существуют, карта актуальна', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /rules-map: \d+ правил реестра \+ \d+ разделов AGENTS, карта актуальна/)
})

test('rules-map: поиск находит правило про секреты и правило про ветку main', () => {
  const r = run(['--query', 'секрет'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /R-09 —/)
  const b = run(['--query', 'ветка main'])
  assert.equal(b.status, 0, b.stderr)
  assert.match(b.stdout, /R-02 —/)
})

test('rules-map: validate ловит дубль id и отсутствующую проверку', () => {
  const errors = validate({
    rules: [
      { id: 'R-01', rule: 'правило раз', doc: 'docs/rules/registry.json', check: 'scripts/nope.mjs', kind: 'script' },
      { id: 'R-01', rule: 'правило два', doc: 'docs/rules/registry.json', check: 'GH-01', kind: 'gh' },
    ],
  })
  assert.ok(errors.some((e) => e.includes('дубль id')))
  assert.ok(errors.some((e) => e.includes('check не найден')))
})

test('rules-map: parseAgents вытаскивает разделы и первый абзац', () => {
  const sections = parseAgents('## Язык\nРусский и код по-английски.\nещё строка\n\n## Git\nВетки в worktree.\n')
  assert.equal(sections.length, 2)
  assert.equal(sections[0].title, 'Язык')
  assert.match(sections[0].gist, /Русский и код/)
  assert.equal(sections[1].title, 'Git')
})
