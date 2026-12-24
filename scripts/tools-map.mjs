#!/usr/bin/env node
// Карта инструментов: docs/tools/registry.json → таблица в docs/portal/tools.md.
// Использование: node scripts/tools-map.mjs --check | --write | --list | --query "<слово>"
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { escapeCell, checkBlock, replaceBlock, cliFail, cliUsage } from './lib/portal-block.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REG = path.join(ROOT, 'docs/tools/registry.json')
const PAGE = path.join(ROOT, 'docs/portal/tools.md')
const START = '<!-- tools-map:start -->'
const END = '<!-- tools-map:end -->'

export function validate(entries) {
  const errors = []
  const ids = new Set()
  for (const e of entries) {
    const id = e && e.id
    if (!id || typeof id !== 'string') { errors.push('запись без id'); continue }
    if (ids.has(id)) errors.push('дубль id: ' + id)
    ids.add(id)
    for (const k of ['kind', 'title', 'entry', 'check', 'cost', 'docs']) {
      if (!e[k] || typeof e[k] !== 'string') errors.push(`${id}: пустое ${k}`)
    }
    for (const k of ['entry', 'docs']) {
      if (!e[k]) continue
      const p = path.resolve(ROOT, e[k])
      if (!p.startsWith(ROOT + path.sep) && p !== ROOT) errors.push(`${id}: ${k} вне репозитория`)
      else if (!fs.existsSync(p)) errors.push(`${id}: ${k} не найден: ${e[k]}`)
    }
  }
  return errors
}

export function render(entries) {
  const lines = [
    START,
    '## Карта инструментов (генерируется `scripts/tools-map.mjs`)',
    '',
    'Одна таблица всех инструментов: что это, куда входить, чем проверить и сколько стоит. Источник — `docs/tools/registry.json`; править только его, затем `node scripts/tools-map.mjs --write`.',
    '',
    '| Инструмент | Вид | Вход | Проверка | Цена | Где читать |',
    '|---|---|---|---|---|---|',
  ]
  for (const e of entries) {
    lines.push(`| ${escapeCell(e.title)} | ${escapeCell(e.kind)} | \`${escapeCell(e.entry)}\` | \`${escapeCell(e.check)}\` | ${escapeCell(e.cost)} | \`${escapeCell(e.docs)}\` |`)
  }
  lines.push(END)
  return lines.join('\n')
}

function load() {
  const raw = JSON.parse(fs.readFileSync(REG, 'utf8'))
  if (!Array.isArray(raw)) throw new Error('registry.json должен быть массивом')
  return raw
}

function main() {
  const args = process.argv.slice(2)
  const entries = load()
  const errors = validate(entries)
  if (args[0] === '--check' || args[0] === '--write') {
    if (errors.length) { for (const e of errors) cliFail(e); process.exit(1) }
  }
  if (args[0] === '--check') {
    if (!fs.existsSync(PAGE)) process.exit(cliFail('нет ' + PAGE))
    const page = fs.readFileSync(PAGE, 'utf8')
    const error = checkBlock(page, {
      start: START, end: END, block: render(entries),
      missing: 'в docs/portal/tools.md нет маркеров tools-map',
      stale: 'карта инструментов устарела: выполните node scripts/tools-map.mjs --write',
    })
    if (error) process.exit(cliFail(error))
    console.log(`tools-map: ${entries.length} инструментов, карта актуальна`)
  } else if (args[0] === '--write') {
    let page = fs.readFileSync(PAGE, 'utf8')
    page = replaceBlock(page, { start: START, end: END, block: render(entries), append: true })
    fs.writeFileSync(PAGE, page)
    console.log(`tools-map: записано ${entries.length} инструментов в docs/portal/tools.md`)
  } else if (args[0] === '--list') {
    for (const e of entries) console.log(`${e.id} — ${e.title} (${e.entry})`)
  } else if (args[0] === '--query') {
    const q = (args[1] || '').toLowerCase()
    const hits = entries.filter((e) => [e.id, e.kind, e.title, e.entry, e.check, e.docs].join(' ').toLowerCase().includes(q))
    if (!hits.length) { console.log('tools-map: не найдено'); process.exit(1) }
    for (const e of hits) console.log(`${e.id} — ${e.title} → ${e.entry}`)
  } else {
    process.exit(cliUsage('node scripts/tools-map.mjs --check | --write | --list | --query "<слово>"', args.length > 0))
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
