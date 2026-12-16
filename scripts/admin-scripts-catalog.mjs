#!/usr/bin/env node
// Read-only каталог админ-скриптов: docs/admin-scripts.md → docs/portal/tools.md.
// Использование: node scripts/admin-scripts-catalog.mjs --check | --write
// Кнопок запуска нет: страница только показывает операцию, вход, проверку и откат.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'docs/admin-scripts.md')
const PAGE = path.join(ROOT, 'docs/portal/tools.md')
export const START = '<!-- admin-scripts:start -->'
export const END = '<!-- admin-scripts:end -->'

function splitCells(line) {
  const s = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells = []
  let cur = ''
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i += 1; continue }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

/** Разбирает таблицу «Операция | Точка входа | Проверка | Откат» из docs/admin-scripts.md. */
export function parseAdminScripts(markdown) {
  const lines = String(markdown || '').split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim().startsWith('|') && splitCells(line)[0] === 'Операция')
  if (start < 0) return []
  const rows = []
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line.startsWith('|')) break
    const cells = splitCells(line)
    if (cells.every((c) => /^:?-{3,}:?$/.test(c))) continue
    if (cells.length !== 4) throw new Error(`строка ${i + 1}: ожидается 4 ячейки, получено ${cells.length}`)
    rows.push({ operation: cells[0], entry: cells[1], check: cells[2], rollback: cells[3] })
  }
  return rows
}

export function validate(entries) {
  const errors = []
  if (!Array.isArray(entries) || entries.length === 0) {
    errors.push('таблица админ-скриптов пуста или не найдена')
    return errors
  }
  const seen = new Set()
  for (const e of entries) {
    for (const k of ['operation', 'entry', 'check', 'rollback']) {
      if (!e || !e[k] || !String(e[k]).trim()) errors.push(`${e?.operation || 'строка'}: пустое ${k}`)
    }
    if (e && seen.has(e.operation)) errors.push('дубль операции: ' + e.operation)
    if (e) seen.add(e.operation)
  }
  return errors
}

export function render(entries) {
  const esc = (s) => String(s).replace(/\|/g, '\\|')
  const lines = [
    START,
    '## Админ-скрипты (каталог только для чтения)',
    '',
    'Детерминированные операции из `docs/admin-scripts.md`: операция, точка входа, проверка и откат. Кнопок запуска нет — страница только показывает команды; запуск — вручную по правилу «бэкап → проверка → откат». Источник — `docs/admin-scripts.md`; обновить: `node scripts/admin-scripts-catalog.mjs --write`.',
    '',
    '| Операция | Точка входа | Проверка | Откат |',
    '|---|---|---|---|',
  ]
  for (const e of entries) {
    lines.push(`| ${esc(e.operation)} | ${esc(e.entry)} | ${esc(e.check)} | ${esc(e.rollback)} |`)
  }
  lines.push(END)
  return lines.join('\n')
}

/** Проверяет блок в странице; пустая строка — всё актуально. */
export function checkCatalog(page, entries) {
  const blockStart = page.indexOf(START)
  const blockEnd = page.indexOf(END)
  if (blockStart < 0 || blockEnd < blockStart) return 'в docs/portal/tools.md нет маркеров admin-scripts'
  if (page.slice(blockStart, blockEnd + END.length) !== render(entries)) {
    return 'каталог админ-скриптов устарел: выполните node scripts/admin-scripts-catalog.mjs --write'
  }
  return ''
}

/** Заменяет блок; без маркеров падает, чтобы не дописать вторую секцию. */
export function writeCatalog(page, entries) {
  const blockStart = page.indexOf(START)
  const blockEnd = page.indexOf(END)
  if (blockStart < 0 || blockEnd < blockStart) throw new Error('в docs/portal/tools.md нет маркеров admin-scripts')
  return page.slice(0, blockStart) + render(entries) + page.slice(blockEnd + END.length)
}

function main() {
  const args = process.argv.slice(2)
  let entries
  try {
    entries = parseAdminScripts(fs.readFileSync(SRC, 'utf8'))
  } catch (e) {
    console.error('✗ ' + e.message)
    process.exit(1)
  }
  const errors = validate(entries)
  if (args[0] === '--check' || args[0] === '--write') {
    if (errors.length) {
      for (const e of errors) console.error('✗ ' + e)
      process.exit(1)
    }
    if (!fs.existsSync(PAGE)) {
      console.error('✗ нет ' + PAGE)
      process.exit(1)
    }
    const page = fs.readFileSync(PAGE, 'utf8')
    if (args[0] === '--check') {
      const error = checkCatalog(page, entries)
      if (error) {
        console.error('✗ ' + error)
        process.exit(1)
      }
      console.log(`admin-scripts-catalog: ${entries.length} операций, каталог актуален`)
      return
    }
    let next
    try {
      next = writeCatalog(page, entries)
    } catch (e) {
      console.error('✗ ' + e.message)
      process.exit(1)
    }
    fs.writeFileSync(PAGE, next)
    console.log(`admin-scripts-catalog: записано ${entries.length} операций в docs/portal/tools.md`)
    return
  }
  console.log('Использование: node scripts/admin-scripts-catalog.mjs --check | --write')
  process.exit(args.length ? 1 : 0)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
