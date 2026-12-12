#!/usr/bin/env node
/**
 * @file scripts/catalog-check.mjs
 * @role Каталог портала против реальности: у каждой записи есть источник, вид и уникальный адрес.
 * @usage node scripts/catalog-check.mjs [--quiet]
 * @invariants Только читает docs/portal/catalog.json и файловую систему.
 * @exports validate, KIND_SET
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = 'docs/portal/catalog.json'
export const KIND_SET = new Set(['plugin', 'skill', 'prompt'])
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function validate(entries, { fileExists = existsSync, root = ROOT, skills = null, prompts = null } = {}) {
  const errors = []
  if (!Array.isArray(entries)) return ['каталог: entries должен быть массивом']
  const seen = new Set()
  for (const entry of entries) {
    const name = entry && entry.slug ? entry.slug : '(без slug)'
    if (!entry || typeof entry !== 'object') { errors.push('каталог: запись не объект'); continue }
    if (!KIND_SET.has(entry.kind)) errors.push(`${name}: неизвестный вид «${entry.kind}»`)
    if (!SLUG.test(String(entry.slug || ''))) errors.push(`${name}: slug не по формату`)
    for (const field of ['title', 'summary', 'doc']) {
      if (!entry[field] || typeof entry[field] !== 'string') errors.push(`${name}: нет поля ${field}`)
    }
    if (entry.version !== undefined && typeof entry.version !== 'string') errors.push(`${name}: версия не строка`)
    const key = `${entry.kind}/${entry.slug}`
    if (seen.has(key)) errors.push(`${name}: дубль ${key}`)
    seen.add(key)
    if (entry.doc && !fileExists(join(root, entry.doc))) errors.push(`${name}: источника ${entry.doc} нет`)
  }
  const present = new Set(entries.filter((e) => e && typeof e === 'object').map((e) => `${e.kind}/${e.slug}`))
  if (skills) for (const slug of skills) if (!present.has('skill/' + slug)) errors.push(`не хватает скилла ${slug}`)
  if (prompts) for (const slug of prompts) if (!present.has('prompt/' + slug)) errors.push(`не хватает промпта ${slug}`)
  return errors
}

function main() {
  const quiet = process.argv.includes('--quiet')
  const data = JSON.parse(readFileSync(join(ROOT, SOURCE), 'utf8'))
  const entries = data.entries
  const skills = readdirSync(join(ROOT, '.agents', 'skills')).filter((name) => existsSync(join(ROOT, '.agents', 'skills', name, 'SKILL.md')))
  const prompts = readdirSync(join(ROOT, 'docs', 'prompts')).filter((name) => name.endsWith('.md')).map((name) => name.replace(/\.md$/, ''))
  const errors = validate(entries, { skills, prompts })
  if (errors.length) {
    for (const error of errors) console.error('ошибка: ' + error)
    console.error(`записей: ${entries.length}; ошибок: ${errors.length}`)
    return 1
  }
  if (!quiet) console.log(`каталог: ${entries.length} записей, все источники на месте`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
