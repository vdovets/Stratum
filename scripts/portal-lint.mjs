#!/usr/bin/env node
/**
 * @file scripts/portal-lint.mjs
 * @role Локальная проверка источников портала без python: страница бота собрана
 *       из настоящих файлов, схема на месте, команды читаемы, источники реестра страниц существуют.
 * @usage node scripts/portal-lint.mjs [--root <путь>]
 * @invariants Только читает файлы; сеть, python и сборка html не нужны.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Прочитать файл или вернуть null. */
function read(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

/**
 * Проверки, которые раньше жили только в python-сборке на сервере.
 * @returns {{ok: boolean, errors: string[], checked: number}}
 */
export function lintPortal({ root = DEFAULT_ROOT } = {}) {
  const errors = []
  let checked = 0
  const must = (rel) => {
    checked += 1
    const text = read(join(root, rel))
    if (text === null) errors.push(`нет файла: ${rel}`)
    return text
  }

  const features = must('docs/portal/bot-features.md')
  if (features) {
    for (const heading of ['## Что умеет', '## Как это работает', '## Служебные темы']) {
      if (!features.includes(heading)) errors.push(`bot-features.md: нет раздела «${heading.replace(/^## /, '')}»`)
    }
    if (!/\| «Алерты»/.test(features)) errors.push('bot-features.md: в таблице служебных тем нет «Алерты»')
  }

  const svg = must('docs/portal/bot-flow.svg')
  if (svg) {
    if (!/<svg[\s>]/.test(svg)) errors.push('bot-flow.svg: нет <svg>')
    if (!svg.includes('</svg>')) errors.push('bot-flow.svg: нет закрывающего </svg>')
    if (!/role="img"/.test(svg)) errors.push('bot-flow.svg: нет role="img" (доступность)')
  }

  const ui = must('projects/tgbridge/src/ui.js')
  if (ui) {
    const commands = [...ui.matchAll(/\['([a-z_]+)', '([^']+)'\]/g)]
    checked += 1
    if (commands.length < 50) errors.push(`ui.js: команд ${commands.length}, ожидалось не меньше 50`)
    for (const [, name, desc] of commands) {
      if (!desc.includes(' · ')) errors.push(`ui.js: у /${name} нет группы («Группа · описание»)`)
    }
  }

  const registry = must('docs/portal/registry.json')
  if (registry) {
    let pages = []
    try {
      const parsed = JSON.parse(registry)
      pages = Array.isArray(parsed?.pages) ? parsed.pages : []
    } catch (e) {
      errors.push(`registry.json: не читается как JSON — ${e.message}`)
    }
    for (const page of pages) {
      const source = page?.source
      if (typeof source === 'string' && /^(projects|infra|docs)\//.test(source) && !existsSync(join(root, source.replace(/\/$/, '')))) {
        errors.push(`registry.json: страница «${page.slug}» ссылается на отсутствующий источник ${source}`)
      }
    }
  }

  return { ok: errors.length === 0, errors, checked }
}

function main(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--root')
  const root = i >= 0 && argv[i + 1] ? resolve(argv[i + 1]) : DEFAULT_ROOT
  const result = lintPortal({ root })
  if (result.ok) {
    console.log(`портал линт: чисто (${result.checked} проверок, без python)`)
    return 0
  }
  console.error('портал линт: найдено проблем — ' + result.errors.length)
  for (const error of result.errors) console.error('  - ' + error)
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
