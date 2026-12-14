#!/usr/bin/env node
/**
 * @file scripts/registry-check.mjs
 * @role Проверка реестра страниц портала `docs/portal/registry.json`: строки целы,
 *       адреса не повторяются, группы и папки идут подряд, источники на диске, бюджет корней.
 * @usage node scripts/registry-check.mjs [--root DIR] [--quiet]
 * @invariants Только читает; сборку и python не запускает. Бюджет корней — ошибка:
 *             дерево из семи корней решено владельцем 14.12 (дальше — только внутрь).
 * @exports checkRegistry, readRegistry, REGISTRY_PATH
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const REGISTRY_PATH = join('docs', 'portal', 'registry.json')
const SLUG = /^[a-z0-9_-]+\.html$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const LOCAL_SOURCE = /^(docs|projects|infra)\//

/** Прочитать реестр из корня; ошибка — строкой, без исключения. */
export function readRegistry(root = DEFAULT_ROOT) {
  const path = join(root, REGISTRY_PATH)
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return { registry: null, error: `нет файла: ${REGISTRY_PATH}` }
  }
  try {
    return { registry: JSON.parse(text), error: null }
  } catch (e) {
    return { registry: null, error: `${REGISTRY_PATH}: не JSON — ${e.message}` }
  }
}

/**
 * Решение проверки: ошибки ломают сборку, предупреждения показывают долг.
 * `stat` подставляется тестом, чтобы не трогать диск.
 */
export function checkRegistry(registry, { root = DEFAULT_ROOT, stat = existsSync } = {}) {
  const errors = []
  const warnings = []
  const pages = Array.isArray(registry?.pages) ? registry.pages : null
  const groups = Array.isArray(registry?.groups) ? registry.groups : null
  if (!pages || !pages.length) {
    return { errors: ['registry.json: нет списка страниц («pages» пуст или не массив)'], warnings }
  }
  if (!groups || !groups.length) errors.push('registry.json: нет списка групп («groups»)')
  const groupSet = new Set(groups || [])
  const seen = new Set()
  const closed = new Set()
  const seenGroups = []
  let lastGroup = null
  let lastFolder = null
  const seenFolders = new Set()
  pages.forEach((page, i) => {
    const where = `registry.json: строка ${i + 1}` + (page?.slug ? ` (${page.slug})` : '')
    for (const field of ['slug', 'title', 'group', 'source', 'checked']) {
      if (typeof page?.[field] !== 'string' || !page[field].trim()) errors.push(`${where}: пустое поле ${field}`)
    }
    if (typeof page?.slug === 'string') {
      if (!SLUG.test(page.slug)) errors.push(`${where}: slug не похож на имя страницы (.html)`)
      if (seen.has(page.slug)) errors.push(`${where}: slug повторяется`)
      seen.add(page.slug)
    }
    if (typeof page?.checked === 'string' && !DAY.test(page.checked)) {
      errors.push(`${where}: checked не дата ГГГГ-ММ-ДД`)
    }
    if (typeof page?.group === 'string' && groupSet.size) {
      if (!groupSet.has(page.group)) errors.push(`${where}: группа «${page.group}» не объявлена в groups`)
      if (page.group !== lastGroup) {
        if (closed.has(page.group)) errors.push(`${where}: группа «${page.group}» идёт не подряд`)
        closed.add(lastGroup)
        seenGroups.push(page.group)
        lastGroup = page.group
        lastFolder = null
        seenFolders.clear()
      }
      const folder = typeof page?.folder === 'string' ? page.folder.trim() : ''
      if (page?.folder !== undefined && (typeof page.folder !== 'string' || !folder)) {
        errors.push(`${where}: folder должен быть непустой строкой`)
      }
      if (folder) {
        if (folder !== lastFolder) {
          if (seenFolders.has(folder)) errors.push(`${where}: папка «${folder}» в группе «${page.group}» идёт не подряд`)
          seenFolders.add(folder)
          lastFolder = folder
        }
      } else {
        lastFolder = null
      }
    }
    if (typeof page?.source === 'string' && LOCAL_SOURCE.test(page.source)) {
      const rel = page.source.replace(/\/$/, '')
      if (!stat(join(root, rel))) errors.push(`${where}: источник не найден: ${page.source}`)
    }
  })
  if (groups) {
    for (const group of groups) {
      if (!seenGroups.includes(group)) errors.push(`registry.json: группа «${group}» объявлена, но страниц в ней нет`)
    }
    const expected = groups.filter((group) => seenGroups.includes(group))
    if (seenGroups.join('|') !== expected.join('|')) {
      warnings.push('registry.json: порядок groups не совпадает с порядком строк')
    }
  }
  const budget = Number(registry?.roots_budget)
  if (!Number.isInteger(budget) || budget <= 0) {
    errors.push('registry.json: нет бюджета корней (roots_budget) — нужно целое положительное')
  } else if (groups && groups.length > budget) {
    errors.push(`registry.json: корней ${groups.length} при бюджете ${budget} — восьмой корень не заводится`)
  }
  return { errors, warnings }
}

function main(argv = process.argv.slice(2)) {
  const at = argv.indexOf('--root')
  const root = at >= 0 && argv[at + 1] ? resolve(argv[at + 1]) : DEFAULT_ROOT
  const quiet = argv.includes('--quiet')
  const { registry, error } = readRegistry(root)
  if (error) {
    console.error('ошибка: ' + error)
    process.exitCode = 1
    return
  }
  const { errors, warnings } = checkRegistry(registry, { root })
  if (!quiet) for (const warning of warnings) console.error('предупреждение: ' + warning)
  if (errors.length) {
    for (const item of errors) console.error('ошибка: ' + item)
    process.exitCode = 1
    return
  }
  if (!quiet) console.log(`реестр: ${registry.pages.length} страниц, ${registry.groups?.length ?? 0} групп — цел`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main()
