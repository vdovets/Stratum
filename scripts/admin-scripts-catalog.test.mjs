import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAdminScripts, validate, render, checkCatalog, writeCatalog, START, END } from './admin-scripts-catalog.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/admin-scripts-catalog.mjs')
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('admin-scripts-catalog: каталог актуален и без кнопок выполнения', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /admin-scripts-catalog: \d+ операций, каталог актуален/)
  const page = readFileSync(path.join(root, 'docs/portal/tools.md'), 'utf8')
  const blockStart = page.indexOf(START)
  const blockEnd = page.indexOf(END)
  assert.ok(blockStart >= 0 && blockEnd > blockStart, 'нет маркеров admin-scripts в docs/portal/tools.md')
  const block = page.slice(blockStart, blockEnd)
  assert.doesNotMatch(block, /<\s*\/?\s*(button|form|a\b|script|input)\b|href\s*=|javascript:|onclick|onClick|callAction|alert\(|confirm\(|fetch\(/i)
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

test('admin-scripts-catalog: ловит устаревший каталог, пропавшие маркеры и битую строку', () => {
  const md = '| Операция | Точка входа | Проверка | Откат |\n|---|---|---|---|\n| Оп | `a` | `b` | `c` |\n'
  const entries = parseAdminScripts(md)
  assert.match(checkCatalog('\n' + render(entries) + '\n', entries), /^$/)
  assert.match(checkCatalog('\n' + render(entries) + '\n', [{ ...entries[0], operation: 'Другое' }]), /устарел/)
  assert.match(checkCatalog('без маркеров', entries), /нет маркеров/)
  assert.throws(() => writeCatalog('без маркеров', entries), /нет маркеров/)
  assert.throws(() => parseAdminScripts('| Операция | Точка входа | Проверка | Откат |\n|---|---|---|---|\n| x | y |\n'), /4 ячейки/)
})
