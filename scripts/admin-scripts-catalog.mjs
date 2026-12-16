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
const START = '<!-- admin-scripts:start -->'
const END = '<!-- admin-scripts:end -->'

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
    if (cells.length < 4) continue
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

function main() {
  const args = process.argv.slice(2)
  const entries = parseAdminScripts(fs.readFileSync(SRC, 'utf8'))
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
    const i = page.indexOf(START)
    const j = page.indexOf(END)
    const block = render(entries)
    if (args[0] === '--check') {
      if (i < 0 || j < i) {
        console.error('✗ в docs/portal/tools.md нет маркеров admin-scripts')
        process.exit(1)
      }
      if (page.slice(i, j + END.length) !== block) {
        console.error('✗ каталог админ-скриптов устарел: выполните node scripts/admin-scripts-catalog.mjs --write')
        process.exit(1)
      }
      console.log(`admin-scripts-catalog: ${entries.length} операций, каталог актуален`)
      return
    }
    const next = i >= 0 && j > i
      ? page.slice(0, i) + block + page.slice(j + END.length)
      : page.trimEnd() + '\n\n' + block + '\n'
    fs.writeFileSync(PAGE, next)
    console.log(`admin-scripts-catalog: записано ${entries.length} операций в docs/portal/tools.md`)
    return
  }
  console.log('Использование: node scripts/admin-scripts-catalog.mjs --check | --write')
  process.exit(args.length ? 1 : 0)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
