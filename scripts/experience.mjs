#!/usr/bin/env node
// Реестр опыта «урок → правило → где проверяется»: docs/experience/registry.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const registryPath = path.join(root, 'docs/experience/registry.json')
const args = process.argv.slice(2)
let reg = registryPath
const qIndex = args.indexOf('--query')
const rIndex = args.indexOf('--registry')
if (rIndex >= 0) { reg = path.resolve(args[rIndex + 1] || ''); args.splice(rIndex, 2) }
const query = qIndex >= 0 ? args[qIndex + 1] || '' : ''

function load(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!Array.isArray(raw)) throw new Error('registry.json должен быть массивом')
  return raw
}
function validate(entries) {
  const errors = []
  const seen = new Set()
  for (const e of entries) {
    const id = e && e.id
    if (!id || typeof id !== 'string') { errors.push('запись без id'); continue }
    if (seen.has(id)) errors.push(`дубль id: ${id}`)
    seen.add(id)
    for (const k of ['lesson', 'rule', 'check', 'source']) {
      if (!e[k] || typeof e[k] !== 'string') errors.push(`${id}: пустое ${k}`)
    }
    for (const k of ['check', 'source']) {
      if (!e[k]) continue
      const p = path.resolve(root, e[k])
      if (!p.startsWith(root + path.sep) && p !== root) errors.push(`${id}: ${k} вне репозитория`)
      else if (!fs.existsSync(p)) errors.push(`${id}: ${k} не найден: ${e[k]}`)
    }
  }
  return errors
}

try {
  const entries = load(reg)
  if (args[0] === '--check') {
    const errors = validate(entries)
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    console.log(`опыт: ${entries.length} записей, проверки на месте`)
  } else if (args[0] === '--query') {
    const needle = query.toLowerCase()
    const hits = entries.filter((e) => [e.id, e.lesson, e.rule, e.check, e.source].join(' ').toLowerCase().includes(needle))
    if (!hits.length) { console.log('опыт: не найдено'); process.exit(1) }
    for (const e of hits) console.log(`${e.id} — ${e.lesson} → ${e.rule} (${e.check})`)
  } else if (args[0] === '--list') {
    for (const e of entries) console.log(`${e.id} — ${e.lesson} → ${e.rule} (${e.check})`)
  } else {
    console.log('Использование: node scripts/experience.mjs --check | --list | --query "<слово>" [--registry <файл>]')
    process.exit(args.length ? 1 : 0)
  }
} catch (err) {
  console.error('experience: ' + err.message)
  process.exit(1)
}
