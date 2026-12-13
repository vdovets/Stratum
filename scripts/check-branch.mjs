#!/usr/bin/env node
/**
 * @file scripts/check-branch.mjs
 * @role Проверка ветки до PR: версия выше main и не занята, T-ID свободны,
 *       команды и тесты сходятся с доками, база не отстала.
 * @exports main, parseArgs, runChecks, semverCompare, nextPatch, extractIds,
 *          countDocCommands, checkFreshness, checkVersions, checkDuplicateVersions,
 *          checkTestIds, checkNumbers, checkTestCounts, checkReleaseTags
 *
 * Зачем: 2026-12-07 три параллельные сессии дали три коллизии за день —
 * регресс версии (ветка 1.12.0 против main 1.13.0), занятые T-ID (задание
 * просило T-130…T-135, триплекс занял T-128…T-143) и ручные числа в доках
 * (код 58 команд, доки 57). Всё это ловилось глазами уже после PR.
 *
 * Правила — docs/parallel-sessions.md, разбор и «что делать» — docs/branch-guard.md.
 *
 * Использование:
 *   node scripts/check-branch.mjs                # локальные проверки текущей ветки
 *   node scripts/check-branch.mjs --network      # + дубли версий в открытых PR (нужен токен)
 *   node scripts/check-branch.mjs --tests        # + сверка числа тестов с CHANGELOG (предупреждение)
 *   node scripts/check-branch.mjs --quiet        # только ошибки и предупреждения (preflight)
 *   node scripts/check-branch.mjs --json         # машиночитаемо
 *   node scripts/check-branch.mjs --repo <путь> --base <ref>   # для фикстур
 *
 * Код возврата: 0 — чисто (возможны предупреждения), 1 — есть ошибки,
 * 2 — не репозиторий или неверные аргументы.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compareVersions, projectVersion, tagName } from './release-tag.mjs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  collectClaims, extractIds, formatRange, makeGit, nextPatch, parseRemote, resolveToken, semverCompare,
} from './lib/claims.mjs'

export { extractIds, nextPatch, semverCompare }

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
const TEST_PLAN = 'docs/tgbridge-test-plan.md'
const REGISTRY = 'docs/recon/registry.md'
const MATRIX = 'docs/recon/matrix.md'
const BRIDGE_DOC = 'docs/telegram-bridge.md'

// Документы проекта не поставляются в образ: их правка версию не требует.
const DOC_NAMES = new Set([
  'CONTRIBUTING.md', 'README.md', 'ROADMAP.md', 'START-HERE.md',
  'CONTEXT.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSE', 'LICENSE.md',
])

export function parseArgs(argv) {
  const opts = {
    quiet: false, json: false, network: false, tests: false, help: false,
    repo: DEFAULT_REPO, base: null, branch: null,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--quiet': opts.quiet = true; break
      case '--json': opts.json = true; break
      case '--network': opts.network = true; break
      case '--tests': opts.tests = true; break
      case '--help': case '-h': opts.help = true; break
      case '--repo': {
        const value = argv[i + 1]
        if (!value) throw new Error('--repo без значения')
        opts.repo = resolve(value); i += 1; break
      }
      case '--base': {
        const value = argv[i + 1]
        if (!value) throw new Error('--base без значения')
        opts.base = value; i += 1; break
      }
      case '--branch': {
        const value = argv[i + 1]
        if (!value) throw new Error('--branch без значения')
        opts.branch = value; i += 1; break
      }
      default: throw new Error('неизвестный аргумент: ' + arg)
    }
  }
  return opts
}


function makeContext(opts) {
  const git = makeGit(opts.repo)
  const root = git.try('rev-parse', '--show-toplevel')
  if (!root) throw new Error('не git-репозиторий: ' + opts.repo)

  let base = opts.base
  if (!base) {
    if (git.try('rev-parse', '--verify', '-q', 'origin/main')) base = 'origin/main'
    else if (git.try('rev-parse', '--verify', '-q', 'main')) base = 'main'
    else throw new Error('нет ни origin/main, ни main — укажите --base')
  } else if (!git.try('rev-parse', '--verify', '-q', base)) {
    throw new Error('неизвестная база: ' + base)
  }

  const branch = opts.branch
    || git.try('rev-parse', '--abbrev-ref', 'HEAD')
    || 'HEAD'
  const detached = branch === 'HEAD'
  const name = detached ? (process.env.GH_HEAD_REF || 'HEAD') : branch

  return {
    repo: root,
    git,
    base,
    baseSha: git.try('rev-parse', '--short', base) || '?',
    headSha: git.try('rev-parse', '--short', 'HEAD') || '?',
    branch: name,
    detached,
    opts,
  }
}

function makeReport() {
  const facts = []
  const errors = []
  const warnings = []
  return {
    facts,
    errors,
    warnings,
    fact(label, value) { facts.push({ label, value }) },
    error(message) { errors.push(message) },
    warn(message) { warnings.push(message) },
  }
}

// --- общие помощники -------------------------------------------------------

// Разбор версий и semver — в scripts/lib/claims.mjs (общий с claim.mjs).

function readText(path) {
  try { return readFileSync(path, 'utf8') } catch { return null }
}

function readJsonGit(git, ref, path) {
  const raw = git.try('show', `${ref}:${path}`)
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

function projectDirs(repo) {
  const dir = join(repo, 'projects')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'package.json')))
    .map((entry) => entry.name)
}

function isDocPath(relative) {
  const parts = relative.split('/')
  if (parts.includes('docs')) return true
  return DOC_NAMES.has(parts[parts.length - 1])
}

// --- проверка 1: свежесть базы --------------------------------------------

export function checkFreshness(ctx, report) {
  const { git, base } = ctx
  if (git.ok('merge-base', '--is-ancestor', base, 'HEAD')) {
    report.fact('свежесть', `ветка не отстаёт от ${base}`)
    return
  }
  const behind = Number(git.try('rev-list', '--count', `HEAD..${base}`) || 0)
  const mergeBase = git.try('merge-base', base, 'HEAD')
  let overlap = []
  if (mergeBase) {
    const ours = (git.try('diff', '--name-only', `${mergeBase}..HEAD`) || '').split('\n').filter(Boolean)
    const theirs = new Set(
      (git.try('diff', '--name-only', `${mergeBase}..${base}`) || '').split('\n').filter(Boolean),
    )
    overlap = ours.filter((file) => theirs.has(file))
  }
  const shown = overlap.slice(0, 8).join(', ')
  const tail = overlap.length > 8 ? ` и ещё ${overlap.length - 8}` : ''
  if (overlap.length) {
    report.error(
      `ветка отстала от ${base} на ${behind} комм. и правит те же файлы: ${shown}${tail}; ` +
      `сначала \`git rebase ${base}\`, потом PR`,
    )
  } else {
    report.warn(`ветка отстала от ${base} на ${behind} комм. — перед PR: \`git rebase ${base}\``)
  }
  report.fact('свежесть', `отстаёт на ${behind} комм. от ${base}`)
}

// --- проверка 2: версии ----------------------------------------------------

export function checkVersions(ctx, report) {
  const claimed = []
  const skipped = []
  for (const project of projectDirs(ctx.repo)) {
    const path = `projects/${project}/package.json`
    const headFile = join(ctx.repo, path)
    const headJson = JSON.parse(readFileSync(headFile, 'utf8'))
    const baseJson = readJsonGit(ctx.git, ctx.base, path)
    if (!baseJson || !baseJson.version) {
      report.warn(`${project}: в ${ctx.base} нет package.json — версия не проверена`)
      continue
    }
    const changed = (ctx.git.try('diff', '--name-only', `${ctx.base}...HEAD`, '--', `projects/${project}`) || '')
      .split('\n')
      .filter(Boolean)
      .map((file) => file.slice(`projects/${project}/`.length))
      .filter((relative) => !isDocPath(relative))
    if (!changed.length) {
      skipped.push(project)
      continue
    }
    const head = headJson.version
    const base = baseJson.version
    const cmp = semverCompare(head, base)
    if (cmp < 0) {
      report.error(
        `${project}: версия ${head} ниже ${ctx.base} (${base}) — свежая база: ` +
        `renumber на ${nextPatch(base)} (правка) или следующий MINOR`,
      )
    } else if (cmp === 0) {
      report.error(
        `${project}: версия ${head} совпадает с ${ctx.base} — свежая база: ` +
        `renumber на ${nextPatch(base)} (правка) или следующий MINOR`,
      )
    } else {
      claimed.push({ project, version: head, baseVersion: base })
    }
  }
  if (claimed.length) {
    report.fact('версии', claimed.map((item) => `${item.project} ${item.version} > ${item.baseVersion}`).join(', '))
  } else if (skipped.length) {
    report.fact('версии', `без изменений (${skipped.join(', ')})`)
  } else {
    report.fact('версии', 'в проектах версии не менялись')
  }
  return claimed
}


export async function checkDuplicateVersions(ctx, report, claimed) {
  if (!claimed.length) {
    report.fact('занятость', 'новых версий нет — дубли не искались')
    return
  }
  // Тот же расчёт, что у scripts/claim.mjs: main, локальные ветки, открытые PR.
  const claims = await collectClaims({
    git: ctx.git,
    repo: ctx.repo,
    base: ctx.base,
    branch: ctx.branch,
    projects: claimed.map((item) => item.project),
    network: ctx.opts.network,
    token: ctx.opts.network ? resolveToken(ctx.git) : null,
    ownerRepo: ctx.opts.network ? parseRemote(ctx.git.try('remote', 'get-url', 'origin')) : null,
  })
  for (const warning of claims.warnings) report.warn(warning)

  const free = []
  for (const item of claimed) {
    const info = claims.projects[item.project] || { occupied: [] }
    const owners = info.occupied
      .filter((owner) => semverCompare(owner.version, item.version) === 0)
      .map((owner) => owner.owner)
    if (owners.length) {
      report.error(
        `версия ${item.project} ${item.version} уже занята: ${owners.join(', ')} — ` +
        'выберите другую; если та ветка уже не нужна, удалите её',
      )
    } else {
      free.push(item)
    }
  }
  if (free.length) {
    report.fact(
      'занятость',
      `${free.map((item) => item.version).join(', ')} свободны; ` +
      `ветки: ${claims.counts.branches}, ${claims.networkNote}`,
    )
  }
}

// --- проверка 2b: теги релизов ---------------------------------------------

/** Последний тег проекта и тег для текущей версии. */
function tagFacts(repo, project, version) {
  const res = spawnSync('git', ['tag', '-l', `${project}-v*`], { cwd: repo, encoding: 'utf8' })
  if (res.status !== 0) return null
  const versions = res.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
    .map((tag) => tag.slice(`${project}-v`.length))
    .sort((a, b) => compareVersions(b, a))
  return { tag: tagName(project, version), exists: versions.includes(version), latest: versions[0] || null }
}

/**
 * Тег релиза: без него релиз не считается выложенным (правило владельца 13.12).
 * Не ошибка, а предупреждение: тег ставит деплой, до выкладки его законно нет.
 */
export function checkReleaseTags(ctx, report) {
  for (const project of projectDirs(ctx.repo)) {
    let version
    try { version = projectVersion(ctx.repo, project) } catch { continue }
    const facts = tagFacts(ctx.repo, project, version)
    if (!facts) continue
    if (facts.exists) {
      report.fact('теги', `${project} ${version} = ${facts.tag}`)
      continue
    }
    const latest = facts.latest ? ` (последний — ${project}-v${facts.latest})` : ' (тегов проекта нет)'
    report.warn(`теги: ${project} ${version} без тега ${facts.tag}${latest} — тег ставит деплой после зелёного /health; без тега релиз не считается выложенным`)
  }
}

// --- проверка 3: T-ID ------------------------------------------------------


function majorOf(id) {
  return Number.parseInt(String(id).slice(2).split('.')[0], 10)
}


export function checkTestIds(ctx, report) {
  const headText = readText(join(ctx.repo, TEST_PLAN))
  if (headText === null) {
    report.warn(`${TEST_PLAN} не найден — T-ID не проверены`)
    return
  }
  const baseText = ctx.git.try('show', `${ctx.base}:${TEST_PLAN}`) || ''
  const headIds = extractIds(headText)
  const baseIds = extractIds(baseText)
  const baseSet = new Set(baseIds)

  const counts = new Map()
  for (const id of headIds) counts.set(id, (counts.get(id) || 0) + 1)
  const duplicates = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id)
  if (duplicates.length) {
    report.error(`в ${TEST_PLAN} повторяются ID: ${duplicates.join(', ')}`)
  }

  const fresh = [...new Set(headIds.filter((id) => !baseSet.has(id)))]
  const maxBase = baseIds.length ? Math.max(...baseIds.map(majorOf)) : -1
  const minFresh = fresh.length ? Math.min(...fresh.map(majorOf)) : Infinity
  if (fresh.length && maxBase >= 0 && minFresh <= maxBase) {
    const proposal = formatRange(maxBase + 1, fresh.length)
    report.error(
      `новые T-ID (${fresh.join(', ')}) пересекаются с занятыми в ${ctx.base} ` +
      `(максимум T-${maxBase}) — свободный диапазон ${proposal}`,
    )
  } else if (fresh.length) {
    report.fact('T-ID', `${fresh.length} новых, свободны (минимум T-${minFresh} > максимум T-${maxBase})`)
  } else {
    report.fact('T-ID', 'новых нет')
  }
}

// --- проверка 4: числа -----------------------------------------------------

export function countDocCommands(text) {
  let inSection = false
  let count = 0
  for (const line of String(text).split('\n')) {
    if (/^## /.test(line)) {
      inSection = /^##\s+Команды\s*$/.test(line)
      continue
    }
    if (inSection && /^\|\s*`\//.test(line)) count += 1
  }
  return count
}

function countCommandsFromCode(repo) {
  const file = join(repo, 'projects/tgbridge/src/ui.js')
  if (!existsSync(file)) return null
  const require = createRequire(import.meta.url)
  const mod = require(file)
  return Array.isArray(mod.BOT_COMMANDS) ? mod.BOT_COMMANDS.length : null
}

function countRegistryGroups(text) {
  if (text === null) return null
  let sum = 0
  let found = 0
  for (const line of text.split('\n')) {
    const match = /^\|\s*BT-0([1-9])\s*\|[^|]*\|\s*(\d+)\s*\|/.exec(line)
    if (match) { sum += Number(match[2]); found += 1 }
  }
  return found ? sum : null
}

function countRegistryTotal(text) {
  if (text === null) return null
  const match = /^\|\s*\*\*итого\*\*\s*\|[^|]*\|\s*\*\*\s*(\d+)\s+команд/m.exec(text)
  return match ? Number(match[1]) : null
}

function countMatrixTotal(text) {
  if (text === null) return null
  // Итог матрицы — строка «Сходится всё: … = N команд»; первое «= N команд»
  // в другом месте файла может оказаться про другое.
  const line = text.split('\n').find((row) => /Сходится/.test(row))
  if (!line) return null
  const match = /=\s*(\d+)\s+команд/.exec(line)
  return match ? Number(match[1]) : null
}

export function checkNumbers(ctx, report) {
  const registry = readText(join(ctx.repo, REGISTRY))
  const matrix = readText(join(ctx.repo, MATRIX))
  const bridge = readText(join(ctx.repo, BRIDGE_DOC))

  const values = [
    ['код BOT_COMMANDS', countCommandsFromCode(ctx.repo)],
    ['реестр BT-01…BT-08', countRegistryGroups(registry)],
    ['реестр «итого»', countRegistryTotal(registry)],
    ['матрица', countMatrixTotal(matrix)],
    ['telegram-bridge.md', bridge === null ? null : countDocCommands(bridge)],
  ]
  const missing = values.filter(([, value]) => value === null).map(([label]) => label)
  if (missing.length) {
    report.error(
      `числа команд: не нашёл ${missing.join(', ')} — проверьте разметку ` +
      '(docs/branch-guard.md, «Числа команд») и заголовки разделов',
    )
    return
  }
  const distinct = new Set(values.map(([, value]) => value))
  if (distinct.size > 1) {
    report.error(
      'команды расходятся: ' + values.map(([label, value]) => `${label} ${value}`).join(', ') +
      ' — правьте доки по коду (`BOT_COMMANDS` в `projects/tgbridge/src/ui.js`)',
    )
    return
  }
  report.fact('числа', `команды ${values[0][1]} = ${values.map(([label]) => label).slice(1).join(' = ')}`)
}

function runTests(repo) {
  const dir = join(repo, 'projects/tgbridge')
  const testDir = join(dir, 'test')
  if (!existsSync(testDir)) return null
  const files = readdirSync(testDir)
    .filter((name) => name.endsWith('.test.js'))
    .map((name) => 'test/' + name)
  if (!files.length) return null
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', ...files],
    { cwd: dir, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 15 * 60 * 1000 },
  )
  const output = (result.stdout || '') + '\n' + (result.stderr || '')
  const pass = /^# pass (\d+)$/m.exec(output)
  const fail = /^# fail (\d+)$/m.exec(output)
  return {
    files: files.length,
    pass: pass ? Number(pass[1]) : null,
    fail: fail ? Number(fail[1]) : null,
  }
}

function lastChangelogTests(repo) {
  const text = readText(join(repo, 'projects/tgbridge/CHANGELOG.md'))
  if (text === null) return null
  const match = /Тестов\s+(\d+)/.exec(text)
  return match ? Number(match[1]) : null
}

export function checkTestCounts(ctx, report) {
  const result = runTests(ctx.repo)
  if (!result) {
    report.warn('тесты tgbridge не найдены — сверка числа тестов пропущена')
    return
  }
  if (result.pass === null) {
    report.warn('не удалось посчитать тесты tgbridge (TAP без итога)')
    return
  }
  if (result.fail && result.fail > 0) {
    report.warn(`тесты падают (${result.fail}) — это поймает \`npm run verify\``)
  }
  const changelog = lastChangelogTests(ctx.repo)
  if (changelog !== null && changelog !== result.pass) {
    report.warn(
      `тестов ${result.pass}, а в CHANGELOG «Тестов ${changelog}» — ` +
      'число в CHANGELOG пишется в релизном коммите',
    )
  }
  report.fact('тесты', `${result.pass}${changelog === null ? '' : ` (CHANGELOG ${changelog})`}`)
}

// --- вывод -----------------------------------------------------------------

export async function runChecks(opts) {
  const ctx = makeContext(opts)
  const report = makeReport()
  checkFreshness(ctx, report)
  const claimed = checkVersions(ctx, report)
  checkReleaseTags(ctx, report)
  await checkDuplicateVersions(ctx, report, claimed)
  checkTestIds(ctx, report)
  checkNumbers(ctx, report)
  if (opts.tests) checkTestCounts(ctx, report)
  return { ctx, report }
}

function render({ ctx, report }, opts) {
  if (opts.json) {
    return JSON.stringify({
      ok: report.errors.length === 0,
      branch: ctx.branch,
      base: ctx.base,
      baseSha: ctx.baseSha,
      headSha: ctx.headSha,
      facts: report.facts,
      errors: report.errors,
      warnings: report.warnings,
    }, null, 2)
  }
  const lines = []
  const quiet = opts.quiet
  if (!quiet) {
    lines.push(`== проверка ветки: ${ctx.branch} против ${ctx.base} (${ctx.baseSha})`)
    for (const fact of report.facts) lines.push(`   ${fact.label}: ${fact.value}`)
  }
  if (report.errors.length) {
    lines.push('== ошибки')
    for (const message of report.errors) lines.push('   ✗ ' + message)
  }
  if (report.warnings.length) {
    lines.push('== предупреждения')
    for (const message of report.warnings) lines.push('   ⚠ ' + message)
  }
  if (!quiet || report.errors.length || report.warnings.length) {
    lines.push(`== итог: ${report.errors.length} ош., ${report.warnings.length} предупр.`)
  }
  return lines.join('\n')
}

const HELP = `Проверка ветки до PR (docs/branch-guard.md)

  node scripts/check-branch.mjs            локально: свежесть, версии, T-ID, числа
  --network   + дубли версий в открытых PR (токен: secrets/gh-token или GH_TOKEN)
  --tests     + число тестов против CHANGELOG (предупреждение)
  --quiet     только ошибки и предупреждения
  --json      машиночитаемо
  --repo <путь> --base <ref>   фикстуры; --branch <имя> — имя ветки при detached HEAD (CI)

Код возврата: 0 — чисто, 1 — ошибки, 2 — аргументы/репозиторий.`

export async function main(argv = process.argv.slice(2)) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }
  if (opts.help) {
    console.log(HELP)
    return 0
  }
  let result
  try {
    result = await runChecks(opts)
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }
  const text = render(result, opts)
  if (text) console.log(text)
  return result.report.errors.length ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main()
  process.exit(code)
}
