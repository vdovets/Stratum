import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAdminScripts, validate, render } from './admin-scripts-catalog.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/admin-scripts-catalog.mjs')
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('admin-scripts-catalog: каталог актуален и без кнопок выполнения', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /admin-scripts-catalog: \d+ операций, каталог актуален/)
  const page = readFileSync(path.join(root, 'docs/portal/tools.md'), 'utf8')
  const i = page.indexOf('<!-- admin-scripts:start -->')
  const j = page.indexOf('<!-- admin-scripts:end -->')
  assert.ok(i >= 0 && j > i, 'нет маркеров admin-scripts в docs/portal/tools.md')
  const block = page.slice(i, j)
  assert.doesNotMatch(block, /<button|<form|onclick|onClick|callAction|alert\(|confirm\(/i)
  assert.match(block, /\| Операция \| Точка входа \| Проверка \| Откат \|/)
})

test('admin-scripts-catalog: парсер читает таблицу и экранирует трубу', () => {
  const md = '# x\n\n| Операция | Точка входа | Проверка | Откат |\n|---|---|---|---|\n| Оп \\| А | `a` | `b` | `c` |\n'
  const rows = parseAdminScripts(md)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].operation, 'Оп | А')
  assert.deepEqual(validate(rows), [])
  assert.match(render(rows), /Оп \\\| А/)
})

test('admin-scripts-catalog: validate ловит пустую таблицу', () => {
  assert.ok(validate([]).length > 0)
})
