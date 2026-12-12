#!/usr/bin/env node
/**
 * @file scripts/spiral-mechanisms.mjs
 * @role Таблица «Механизмы Spiral» против реальности: каждый файл из неё существует,
 *       каждый из обязательных механизмов присутствует.
 * @usage node scripts/spiral-mechanisms.mjs [--quiet]
 * @invariants Только читает docs/portal/spiral.md и файловую систему; ничего не пишет.
 * @exports parseMechanisms, checkMechanisms
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PAGE = 'docs/portal/spiral.md'
export const REQUIRED = [
  'Стражи сессии',
  'Карточка сессии',
  'Журнал инцидентов',
  'Гейт публикации',
  'Виток',
  'Реестр версий',
]

/** Разобрать таблицу механизмов: массив {title, cells[]}. */
export function parseMechanisms(text) {
  const start = text.indexOf('## Механизмы Spiral')
  if (start < 0) return []
  const tail = text.slice(start)
  const end = tail.indexOf('\n## ', 4)
  const block = end > 0 ? tail.slice(0, end) : tail
  const rows = block.split('\n').filter((line) => line.trim().startsWith('|'))
  const out = []
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 3) continue
    if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) continue
    if (cells[0] === 'Механизм') continue
    out.push({ title: cells[0], cells })
  }
  return out
}

/** Пути в обратных кавычках, похожие на файлы репозитория. */
export function fileRefs(cells) {
  const refs = new Set()
  for (const cell of cells) {
    for (const match of cell.matchAll(/`([^`]+)`/g)) {
      const token = match[1].trim()
      if (!token.includes('/')) continue
      if (token.startsWith('--')) continue
      if (token.includes(' ')) continue
      refs.add(token.replace(/[.,]$/, ''))
    }
  }
  return [...refs]
}

export function checkMechanisms(text, { fileExists = existsSync, root = ROOT } = {}) {
  const errors = []
  const rows = parseMechanisms(text)
  const titles = rows.map((row) => row.title)
  for (const required of REQUIRED) {
    if (!titles.includes(required)) errors.push(`нет механизма «${required}»`)
  }
  for (const row of rows) {
    const refs = fileRefs(row.cells)
    if (refs.length === 0) errors.push(`«${row.title}»: ни одного файла в строке`)
    for (const ref of refs) {
      if (!fileExists(join(root, ref))) errors.push(`«${row.title}»: файла ${ref} нет`)
    }
  }
  return { errors, rows: rows.length }
}

function main() {
  const quiet = process.argv.includes('--quiet')
  const text = readFileSync(join(ROOT, PAGE), 'utf8')
  const { errors, rows } = checkMechanisms(text)
  if (errors.length) {
    for (const error of errors) console.error('ошибка: ' + error)
    console.error(`механизмов: ${rows}; ошибок: ${errors.length}`)
    return 1
  }
  if (!quiet) console.log(`механизмы: ${rows}, все файлы на месте`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
