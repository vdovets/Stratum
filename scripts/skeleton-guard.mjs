#!/usr/bin/env node
/**
 * @file scripts/skeleton-guard.mjs
 * @role Один гейт на «скелет» агента: обязательные файлы, единый канон плана в
 *       правилах/скиле/доках, работоспособность скилов (skills-check), версии
 *       плагинов (package.json == VERSION == CHANGELOG) и бюджет контекста
 *       (`context-budget --check`). 0 ИИ, 0 сети, только чтение и готовая команда.
 * @usage node scripts/skeleton-guard.mjs [--root <dir>] [--json]
 * @exports runSkeletonGuard, checkPlanContract, checkRequiredFiles
 * @invariants Код возврата 0 — скелет цел, 1 — есть поломка, 2 — аргументы.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { checkSkills } from './skills-check.mjs'
import { checkPluginVersions } from './plugin-versions.mjs'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')

/** Единый канон плана обязан присутствовать во всех источниках правил. */
export const PLAN_CONTRACT = [
  { file: 'AGENTS.md', must: ['Итог сессии: ИИ/математика', 'Портал:'] },
  { file: 'docs/agents-global.md', must: ['Итог сессии: ИИ/математика', 'Портал:'] },
  { file: '.agents/skills/goal-plan/SKILL.md', must: ['Итог сессии: ИИ/математика', 'Портал'] },
  { file: 'docs/plan-and-goal.md', must: ['Итог сессии: ИИ/математика', 'Портал'] },
  { file: 'docs/agents-details.md', must: ['Итог сессии: ИИ/математика', 'Портал:'] },
  { file: 'docs/inventory-system.md', must: ['точка сборки', 'Проверки'] },
]

export const REQUIRED_FILES = [
  'AGENTS.md',
  'docs/agents-global.md',
  'scripts/skills-check.mjs',
  'scripts/goal-plan-check.mjs',
  'scripts/context-budget.mjs',
  '.agents/skills/goal-plan/SKILL.md',
  '.agents/skills/zodchy/SKILL.md',
  '.agents/skills/no-ai-first/SKILL.md',
  'docs/plan-and-goal.md',
  'docs/agents-details.md',
]

export function checkRequiredFiles(root = ROOT) {
  const missing = REQUIRED_FILES.filter((f) => !existsSync(join(root, f)))
  return { ok: missing.length === 0, detail: missing.length ? `нет: ${missing.join(', ')}` : `файлов: ${REQUIRED_FILES.length}` }
}

export function checkPlanContract(root = ROOT) {
  const errors = []
  for (const { file, must } of PLAN_CONTRACT) {
    const full = join(root, file)
    if (!existsSync(full)) { errors.push(`${file}: нет файла`); continue }
    const text = readFileSync(full, 'utf8')
    for (const phrase of must) {
      if (!text.includes(phrase)) errors.push(`${file}: нет канона «${phrase}»`)
    }
  }
  return { ok: errors.length === 0, detail: errors.length ? errors.join('; ') : `источников: ${PLAN_CONTRACT.length}` }
}

export function checkContextBudget(root = ROOT) {
  const res = spawnSync(process.execPath, [join(root, 'scripts', 'context-budget.mjs'), '--check'], {
    cwd: root, encoding: 'utf8', timeout: 120000,
  })
  const out = `${res.stdout || ''}${res.stderr || ''}`.trim()
  const last = out.split(/\r?\n/).filter(Boolean).slice(-1)[0] || `код ${res.status}`
  return { ok: res.status === 0, detail: res.status === 0 ? last.slice(0, 160) : last.slice(0, 300) }
}

export function runSkeletonGuard(root = ROOT) {
  const results = []
  const files = checkRequiredFiles(root)
  results.push({ name: 'required_files', ok: files.ok, detail: files.detail })
  const plan = checkPlanContract(root)
  results.push({ name: 'plan_contract', ok: plan.ok, detail: plan.detail })
  const skills = checkSkills(root)
  results.push({ name: 'skills', ok: skills.ok, detail: skills.ok ? `ок (${skills.checked})` : skills.errors.join('; ') })
  const versions = checkPluginVersions(root)
  results.push({ name: 'plugin_versions', ok: versions.ok, detail: versions.ok ? `ок (${versions.plugins.length})` : versions.errors.join('; ') })
  const budget = checkContextBudget(root)
  results.push({ name: 'context_budget', ok: budget.ok, detail: budget.detail })
  return { ok: results.every((r) => r.ok), results }
}

function main(argv = process.argv.slice(2)) {
  const value = (flag, fallback = '') => {
    const i = argv.indexOf(flag)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/skeleton-guard.mjs [--root <dir>] [--json]')
    return 0
  }
  const root = value('--root', ROOT)
  const res = runSkeletonGuard(root)
  if (argv.includes('--json')) console.log(JSON.stringify(res, null, 2))
  else if (res.ok) console.log(`скелет: ок (${res.results.length} проверок)`)
  else for (const r of res.results) if (!r.ok) console.log(`скелет FAIL ${r.name}: ${r.detail}`)
  return res.ok ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main())
