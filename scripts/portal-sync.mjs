#!/usr/bin/env node
/**
 * @file scripts/portal-sync.mjs
 * @role Правило «продукт меняется — страница портала меняется в том же PR»:
 *       проверка по диффу, подсказка, обход с причиной.
 * @usage node scripts/portal-sync.mjs --check [--base origin/main]
 *        node scripts/portal-sync.mjs --hint
 *        node scripts/portal-sync.mjs --check --files a.js,b.md --body "text"
 * @invariants Не ходит в сеть; в CI читает причину обхода из тела PR (маркер
 *             `portal-bypass:`), потому что флаг в workflow не передаётся.
 */
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/**
 * Области продукта и страницы, которые их описывают. Новая область — строка здесь;
 * страница без строки в списке не считается обновлённой.
 */
export const AREAS = [
  {
    name: 'бот',
    paths: ['projects/tgbridge/src/', 'projects/tgbridge/CHANGELOG.md', 'projects/tgbridge/package.json'],
    pages: [
      'docs/portal/bot-features.md',
      'docs/portal/bot-flow.svg',
      'docs/portal/guide.md',
      'docs/portal/commands.md',
    ],
    hint: 'страница «Бот» (bot-features.md / bot-flow.svg), «Инструкция» (guide.md) или «Команды» (commands.md)',
  },
  {
    name: 'приёмник и плагины',
    paths: ['infra/', 'docs/questions.md', 'docs/ingress.md'],
    pages: ['docs/portal/plugins.md', 'docs/portal/mcp.md', 'docs/portal/second-opinion.md', 'docs/portal/bot-features.md'],
    hint: 'страница «Плагины», «MCP», «Второе мнение» или раздел бота',
  },
  {
    name: 'портал',
    paths: ['docs/portal/', 'docs/recon/', 'docs/security.md', 'docs/inventory.md'],
    pages: ['docs/portal/', 'docs/recon/', 'docs/security.md', 'docs/inventory.md'],
    hint: 'источники портала меняются самим PR — отдельная страница не нужна',
  },
]

export function changedFiles({ base = 'origin/main', files = null, git = defaultGit } = {}) {
  if (files) return files.filter(Boolean)
  try {
    const list = git(['diff', '--name-only', `--merge-base`, base, 'HEAD'])
    return String(list).split('\n').filter(Boolean)
  } catch (e) {
    return []
  }
}

export function defaultGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
}

/** Причина обхода: явный флаг важнее маркера в теле PR. */
export function readBypass({ body = '', bypass = '' } = {}) {
  if (bypass) return String(bypass).trim()
  const match = /^\s*portal-bypass:\s*(.+)$/mi.exec(String(body || ''))
  return match ? match[1].trim() : ''
}

/**
 * Проверка правила.
 * @returns {{ok: boolean, areas: Array<{name:string, pages:string[], hint:string}>,
 *           reason: string, bypassed?: string}}
 */
export function checkPortal({ files = [], body = '', bypass = '' } = {}) {
  const touched = AREAS.filter((area) => files.some((file) => area.paths.some((p) => file.startsWith(p))))
  const product = touched.filter((area) => area.name !== 'портал')
  if (product.length === 0) {
    return { ok: true, areas: [], reason: 'продуктовых правок нет — страница не нужна' }
  }
  const missing = product.filter((area) =>
    !files.some((file) => area.pages.some((p) => file.startsWith(p))))
  if (missing.length === 0) {
    return { ok: true, areas: product, reason: 'страницы обновлены: ' + product.map((a) => a.name).join(', ') }
  }
  const reason = readBypass({ body, bypass })
  if (reason) return { ok: true, areas: missing, reason: 'обход: ' + reason, bypassed: reason }
  return {
    ok: false,
    areas: missing,
    reason: 'продукт меняется, а страница портала — нет',
  }
}

function main(argv = process.argv.slice(2)) {
  const has = (flag) => argv.includes(flag)
  const opt = (name, def = '') => {
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : def
  }
  const flag = (name) => {
    const item = argv.find((a) => a.startsWith(name + '='))
    return item ? item.slice(name.length + 1) : ''
  }

  if (has('--hint') || argv.length === 0) {
    console.log('Правило: продукт меняется — страница портала меняется в том же PR.')
    for (const area of AREAS) {
      console.log(`- ${area.name}: ${area.hint}`)
    }
    console.log('Проверка: node scripts/portal-sync.mjs --check [--base origin/main]')
    console.log('Обход: --allow-no-portal="причина" и маркер portal-bypass: причина в теле PR.')
    return 0
  }

  const files = opt('--files') ? opt('--files').split(',').map((s) => s.trim()).filter(Boolean) : null
  const result = checkPortal({
    files: changedFiles({ base: opt('--base', 'origin/main'), files }),
    body: process.env.PR_BODY || opt('--body'),
    bypass: flag('--allow-no-portal'),
  })
  if (result.ok) {
    console.log('портал: ' + result.reason)
    return 0
  }
  console.error('портал: ' + result.reason)
  for (const area of result.areas) console.error(`  ${area.name} → обновите: ${area.hint}`)
  console.error('обоснованный обход: --allow-no-portal="причина" и portal-bypass: причина в теле PR')
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
