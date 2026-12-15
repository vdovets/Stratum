#!/usr/bin/env node
/**
 * @file scripts/entity-registry-check.mjs
 * @role Every plugin/module package under infra/ is an entity: it must have a
 *       unique PL- number in docs/recon/registry.md and a row in matrix.md.
 * @usage node scripts/entity-registry-check.mjs --check
 * @invariants Read-only; a missing package.json is skipped, a present package
 *             without a PL row is an error (no silent green).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const REGISTRY = 'docs/recon/registry.md'
export const MATRIX = 'docs/recon/matrix.md'

export function normalizeName(name) {
  return String(name || '').replace(/`/g, '').trim().replace(/^@stratum\//, '').toLowerCase()
}

export function parsePlugins(registryText) {
  const rows = []
  for (const line of String(registryText || '').split('\n')) {
    const m = line.match(/^\|\s*(PL-\d+)\s*\|\s*`?([^`|]+?)`?\s*\|/)
    if (!m) continue
    rows.push({ id: m[1], name: m[2].trim() })
  }
  return rows
}

export function checkEntities(root) {
  const registryPath = join(root, REGISTRY)
  const matrixPath = join(root, MATRIX)
  const errors = []
  if (!existsSync(registryPath)) return { modules: 0, rows: 0, errors: [`нет ${REGISTRY}`] }
  if (!existsSync(matrixPath)) return { modules: 0, rows: 0, errors: [`нет ${MATRIX}`] }

  const rows = parsePlugins(readFileSync(registryPath, 'utf8'))
  const matrix = readFileSync(matrixPath, 'utf8')
  const byName = new Map()
  for (const row of rows) {
    const key = normalizeName(row.name)
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(row.id)
  }

  const infra = join(root, 'infra')
  if (!existsSync(infra)) return { modules: 0, rows: rows.length, errors: ['нет infra/'] }

  let modules = 0
  for (const entry of readdirSync(infra, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const pkgPath = join(infra, entry.name, 'package.json')
    if (!existsSync(pkgPath)) continue
    modules++
    let pkg
    try {
      pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    } catch {
      errors.push(`infra/${entry.name}: битый package.json`)
      continue
    }
    const names = [pkg && pkg.name, entry.name].filter(Boolean).map(normalizeName)
    const ids = [...new Set(names.flatMap((name) => byName.get(name) || []))]
    if (!ids.length) {
      errors.push(`infra/${entry.name} (${pkg && pkg.name ? pkg.name : 'без имени'}): нет PL-строки в ${REGISTRY}`)
      continue
    }
    for (const id of ids) {
      if (!new RegExp(`^\\|\\s*${id}\\b`, 'm').test(matrix)) errors.push(`${id}: нет строки в ${MATRIX}`)
    }
  }
  return { modules, rows: rows.length, errors }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = checkEntities(ROOT)
  console.log(`реестр сущностей: ${result.modules} модулей, ${result.rows} PL-строк, ошибок ${result.errors.length}`)
  if (result.errors.length) {
    for (const error of result.errors) console.error(' - ' + error)
    process.exit(1)
  }
}
