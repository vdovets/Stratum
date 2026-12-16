#!/usr/bin/env node
// Карта инструментов: docs/tools/registry.json → таблица в docs/portal/tools.md.
// Использование: node scripts/tools-map.mjs --check | --write | --list | --query "<слово>"
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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
    const esc = (s) => String(s).replace(/\|/g, '\\|')
    lines.push(`| ${esc(e.title)} | ${esc(e.kind)} | \`${esc(e.entry)}\` | \`${esc(e.check)}\` | ${esc(e.cost)} | \`${esc(e.docs)}\` |`)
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
  if (args[0] === '--check') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    if (!fs.existsSync(PAGE)) { console.error('✗ нет ' + PAGE); process.exit(1) }
    const page = fs.readFileSync(PAGE, 'utf8')
    const i = page.indexOf(START), j = page.indexOf(END)
    if (i < 0 || j < i) { console.error('✗ в docs/portal/tools.md нет маркеров tools-map'); process.exit(1) }
    const current = page.slice(i, j + END.length)
    const expected = render(entries)
    if (current !== expected) { console.error('✗ карта инструментов устарела: выполните node scripts/tools-map.mjs --write'); process.exit(1) }
    console.log(`tools-map: ${entries.length} инструментов, карта актуальна`)
  } else if (args[0] === '--write') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    let page = fs.readFileSync(PAGE, 'utf8')
    const block = render(entries)
    const i = page.indexOf(START), j = page.indexOf(END)
    if (i >= 0 && j > i) page = page.slice(0, i) + block + page.slice(j + END.length)
    else page = page.trimEnd() + '\n\n' + block + '\n'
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
    console.log('Использование: node scripts/tools-map.mjs --check | --write | --list | --query "<слово>"')
    process.exit(args.length ? 1 : 0)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
