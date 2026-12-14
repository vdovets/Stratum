#!/usr/bin/env node
/**
 * @file scripts/portal-map-check.mjs
 * @role Сверка страниц портала: каждая страница из реестра страниц
 *       (`docs/portal/registry.json`) имеет строку в
 *       `docs/portal-map.md` и номер `PR-…` в `docs/recon/registry.md`.
 * @usage node scripts/portal-map-check.mjs [--quiet]
 * @invariants Только читает файлы; ничего не пишет. Направление проверки —
 *             от кода к документам: реестр хранит историю, снятые страницы
 *             (`mysli.html`) законно остаются в нём без страницы в реестре страниц.
 * @exports checkPages, readSources
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BUILD = join('docs', 'portal', 'build.py')
const REGISTRY_JSON = join('docs', 'portal', 'registry.json')
const MAP = join('docs', 'portal-map.md')
const REGISTRY = join('docs', 'recon', 'registry.md')

/** Страницы из реестра `docs/portal/registry.json` плюс отдельная `VERSIONS_PAGE`. */
export function pagesFromRegistry(jsonText, buildText = '') {
  let rows = []
  try {
    const parsed = JSON.parse(jsonText)
    rows = Array.isArray(parsed?.pages) ? parsed.pages : []
  } catch {
    rows = []
  }
  const pages = rows.map((p) => p?.slug).filter((slug) => typeof slug === 'string')
  const single = /^VERSIONS_PAGE\s*=\s*'([a-z0-9_-]+\.html)'/m.exec(buildText)
  if (single) pages.push(single[1])
  return [...new Set(pages)].filter((page) => page !== 'index.html').sort()
}

/** Строки таблицы страниц в `docs/portal-map.md`: `| \`/page.html\` | … |`. */
export function mapPages(text) {
  return new Set([...text.matchAll(/^\|\s*`\/([a-z0-9_-]+\.html)`/gm)].map((m) => m[1]))
}

/** Страницы с номером в реестре сверки: `| PR-12 | \`/page.html\` |`. */
export function registryPages(text) {
  return new Set([...text.matchAll(/^\|\s*PR-\d+\s*\|\s*`\/?([a-z0-9_-]+\.html)`/gm)].map((m) => m[1]))
}

/** Решение: чего не хватает странице, чтобы её было видно и найти в реестре. */
export function checkPages({ pages, inMap, inRegistry }) {
  const errors = []
  for (const page of pages) {
    if (!inMap.has(page)) errors.push(`${page}: нет строки в docs/portal-map.md`)
    if (!inRegistry.has(page)) errors.push(`${page}: нет номера PR-… в docs/recon/registry.md`)
  }
  // Обратное направление — только карта: в реестре снятые страницы остаются историей,
  // а строка карты без страницы в реестре — просто устаревшая документация.
  for (const page of inMap) {
    if (!pages.includes(page)) errors.push(`${page}: строка в карте, а страницы в реестре нет`)
  }
  return errors
}

export function readSources(root = ROOT) {
  return {
    build: readFileSync(join(root, BUILD), 'utf8'),
    registryJson: readFileSync(join(root, REGISTRY_JSON), 'utf8'),
    map: readFileSync(join(root, MAP), 'utf8'),
    registry: readFileSync(join(root, REGISTRY), 'utf8'),
  }
}

function main() {
  const quiet = process.argv.includes('--quiet')
  const { build, registryJson, map, registry } = readSources()
  const pages = pagesFromRegistry(registryJson, build)
  const inMap = mapPages(map)
  const inRegistry = registryPages(registry)
  const errors = checkPages({ pages, inMap, inRegistry })
  if (errors.length) {
    for (const error of errors) console.error('ошибка: ' + error)
    return 1
  }
  if (!quiet) console.log(`страницы портала: ${pages.length}, строка в карте и номер в реестре есть у всех`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
