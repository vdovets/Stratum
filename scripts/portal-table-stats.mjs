#!/usr/bin/env node
/**
 * @file scripts/portal-table-stats.mjs
 * @role Счётчики семантики таблиц на собранном портале: сколько таблиц с шапкой,
 *       у скольких есть `<thead>`, сколько `th` без `scope`, сколько строк-заголовков.
 * @exports —
 *
 * Зачем: цифры «сделано N таблиц» в CHANGELOG и бэклоге должны быть проверяемыми,
 * а не написанными руками (правило `docs/portal/CHANGELOG.md`). Раньше такие числа
 * появлялись только в тексте — воспроизвести их было нечем.
 *
 * Использование:
 *   node scripts/portal-table-stats.mjs /tmp/portal          # любой каталог сборки
 *   node scripts/portal-table-stats.mjs                      # docs/portal/html
 *
 * Код возврата: 0 — все таблицы с заголовками семантичны; 1 — есть дефекты.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(process.argv[2] || join(HERE, '..', 'docs', 'portal', 'html'))

const TABLE = /<table\b[^>]*>[\s\S]*?<\/table>/g
const CODE_TABLE = /<table\b[^>]*class=["']?code/

let pages = 0
let tables = 0
let withHead = 0
let codeTables = 0
let headTh = 0
let rowTh = 0
const badThead = []
const badScope = []

for (const name of readdirSync(OUT).sort()) {
  if (!name.endsWith('.html')) continue
  pages += 1
  const text = readFileSync(join(OUT, name), 'utf8')
  for (const table of text.matchAll(TABLE)) {
    tables += 1
    const html = table[0]
    if (CODE_TABLE.test(html)) { codeTables += 1; continue }
    const hasThead = html.includes('<thead>')
    if (html.includes('scope="col"')) {
      withHead += 1
      if (!hasThead) badThead.push(name)
    }
    for (const th of html.matchAll(/<th\b[^>]*>/g)) {
      if (th[0].includes('scope="row"')) rowTh += 1
      else if (th[0].includes('scope="col"')) headTh += 1
      else badScope.push(`${name}: ${th[0]}`)
    }
  }
}

console.log(`страниц: ${pages}`)
console.log(`таблиц всего: ${tables} (код: ${codeTables}, данные: ${tables - codeTables})`)
console.log(`с шапкой (<thead>, scope="col"): ${withHead}; заголовков строк (scope="row"): ${rowTh}`)
console.log(`th scope="col": ${headTh}`)
if (badThead.length || badScope.length) {
  for (const item of new Set(badThead)) console.log('ПРОБЛЕМА: таблица с scope="col" без <thead>: ' + item)
  for (const item of new Set(badScope)) console.log('ПРОБЛЕМА: th без scope: ' + item)
  process.exit(1)
}
console.log('ИТОГ: все таблицы с заголовками семантичны')
