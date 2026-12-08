#!/usr/bin/env node
// rules-check — реестр правил против реальности.
//
// Зачем: правило без проверки — это память; правило, разошедшееся с кодом, —
// ложь в документах. Проверяем: id и поля, документ существует, проверка
// существует, все GH-01…GH-10 покрыты, в docs/github-rules.md столько же строк.
//
//   node scripts/rules-check.mjs           # отчёт: сколько правил и чем проверяются
//   node scripts/rules-check.mjs --quiet   # только ошибки (для preflight/CI)
//
// Реестр: docs/rules/registry.json. Как добавить правило — docs/rules/README.md.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const REGISTRY = join(ROOT, 'docs', 'rules', 'registry.json')
const GITHUB_DOC = join(ROOT, 'docs', 'github-rules.md')
const GH_IDS = Array.from({ length: 11 }, (_, i) => 'GH-' + String(i + 1).padStart(2, '0'))
const KINDS = new Set(['gh', 'script', 'test', 'manual'])

/**
 * Проверить реестр. fileExists и githubDoc подставляются в тестах.
 * @returns {{errors: string[], counts: object, manual: string[], gh: string[]}}
 */
export function checkRegistry(data, {
  fileExists = existsSync, repoRoot = ROOT, githubDoc = null,
} = {}) {
  const errors = []
  const manual = []
  const gh = []
  const counts = { gh: 0, script: 0, test: 0, manual: 0, total: 0 }
  if (!data || !Array.isArray(data.rules)) {
    return { errors: ['в registry.json нет массива rules'], counts, manual, gh }
  }
  const ids = new Set()
  for (const item of data.rules) {
    counts.total += 1
    const id = item && item.id
    if (!id || !/^R-\d{2}$/.test(id)) errors.push(`id «${id}» не в формате R-NN`)
    else if (ids.has(id)) errors.push(`дубль id ${id}`)
    else ids.add(id)
    if (!item || typeof item.rule !== 'string' || item.rule.trim().length < 5) {
      errors.push(`${id || '?'}: нет описания rule`)
    }
    if (!KINDS.has(item && item.kind)) {
      errors.push(`${id || '?'}: kind «${item && item.kind}» вне gh/script/test/manual`)
      continue
    }
    counts[item.kind] += 1
    if (item.doc && !fileExists(join(repoRoot, item.doc))) {
      errors.push(`${id}: нет документа ${item.doc}`)
    }
    if (item.kind === 'gh') {
      if (!GH_IDS.includes(item.check)) errors.push(`${id}: неизвестная проверка ${item.check}`)
      else gh.push(item.check)
    } else if (item.kind === 'script' || item.kind === 'test') {
      if (!item.check) errors.push(`${id}: kind ${item.kind} без check`)
      else if (!fileExists(join(repoRoot, item.check))) {
        errors.push(`${id}: нет проверки ${item.check}`)
      }
    } else if (item.kind === 'manual') {
      manual.push(id)
    }
  }
  for (const id of GH_IDS) {
    if (!gh.includes(id)) errors.push(`в реестре нет правила с проверкой ${id}`)
  }
  if (githubDoc !== null) {
    const rows = [...String(githubDoc).matchAll(/^\|\s*(GH-\d{2})\s*\|/gm)].map((m) => m[1])
    const unique = new Set(rows)
    if (unique.size !== GH_IDS.length) {
      errors.push(`в docs/github-rules.md ${unique.size} строк GH вместо ${GH_IDS.length}`)
    }
    for (const id of GH_IDS) {
      if (!unique.has(id)) errors.push(`в docs/github-rules.md нет строки ${id}`)
    }
  }
  return { errors, counts, manual, gh }
}

function main() {
  const quiet = process.argv.includes('--quiet')
  let data
  try {
    data = JSON.parse(readFileSync(REGISTRY, 'utf8'))
  } catch (error) {
    console.error('нет или битой реестр docs/rules/registry.json: ' + error.message)
    return 1
  }
  const githubDoc = existsSync(GITHUB_DOC) ? readFileSync(GITHUB_DOC, 'utf8') : null
  if (githubDoc === null) console.error('нет docs/github-rules.md')
  const result = checkRegistry(data, { githubDoc })
  for (const error of result.errors) console.error('ОШИБКА: ' + error)
  if (result.errors.length) return 1
  if (!quiet) {
    const c = result.counts
    console.log(`правила: ${c.total} (gh ${c.gh}, script ${c.script}, test ${c.test}, ` +
      `manual ${c.manual}); без проверки: ${result.manual.join(', ') || 'нет'}`)
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
