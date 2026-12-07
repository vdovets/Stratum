#!/usr/bin/env node
/**
 * @file scripts/check-branch.mjs
 * @role Проверка ветки до PR: версия выше main и не занята, T-ID свободны,
 *       команды и тесты сходятся с доками, база не отстала.
 * @exports main, parseArgs, runChecks, semverCompare, nextPatch, extractIds,
 *          countDocCommands, checkFreshness, checkVersions, checkDuplicateVersions,
 *          checkTestIds, checkNumbers, checkTestCounts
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
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
const DEFAULT_API = 'https://api.github.com'
const TEST_PLAN = 'docs/tgbridge-test-plan.md'
const REGISTRY = 'docs/recon/registry.md'
const MATRIX = 'docs/recon/matrix.md'
const BRIDGE_DOC = 'docs/telegram-bridge.md'
const GITHUB_DATE = '2022-11-28'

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

function makeGit(repo) {
  return {
    run(...args) {
      return execFileSync('git', args, {
        cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    },
    try(...args) {
      try { return this.run(...args) } catch { return null }
    },
    ok(...args) {
      try { this.run(...args); return true } catch { return false }
    },
  }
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

function parseVersion(value) {
  const [core, prerelease] = String(value).split('-', 2)
  const nums = core.split('.').map(Number)
  return { nums, prerelease: prerelease || '' }
}

export function semverCompare(a, b) {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  for (let i = 0; i < 3; i += 1) {
    const x = Number.isFinite(pa.nums[i]) ? pa.nums[i] : 0
    const y = Number.isFinite(pb.nums[i]) ? pb.nums[i] : 0
    if (x !== y) return x < y ? -1 : 1
  }
  // По semver релиз выше своего prerelease: 1.13.0 > 1.13.0-rc.1.
  if (pa.prerelease === pb.prerelease) return 0
  if (!pa.prerelease) return 1
  if (!pb.prerelease) return -1
  return pa.prerelease < pb.prerelease ? -1 : 1
}

export function nextPatch(version) {
  const [major, minor, patch] = String(version).split('-')[0].split('.').map(Number)
  return `${major}.${minor}.${(Number.isFinite(patch) ? patch : 0) + 1}`
}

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

function resolveToken(ctx) {
  if (process.env.GH_TOKEN && process.env.GH_TOKEN.trim()) return process.env.GH_TOKEN.trim()
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) return process.env.GITHUB_TOKEN.trim()
  const common = ctx.git.try('rev-parse', '--path-format=absolute', '--git-common-dir')
  if (!common) return null
  const file = join(dirname(common), 'secrets', 'gh-token')
  const token = readText(file)
  return token && token.trim() ? token.trim() : null
}

function parseRemote(remote) {
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote || '')
  return match ? { owner: match[1], repo: match[2] } : null
}

async function ghApi(ctx, path, token, accept = 'application/vnd.github+json') {
  const api = (process.env.GITHUB_API_URL || DEFAULT_API).replace(/\/$/, '')
  const res = await fetch(api + path, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: accept,
      'X-GitHub-Api-Version': GITHUB_DATE,
      'User-Agent': 'stratum-branch-guard',
    },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return accept.includes('raw') ? res.text() : res.json()
}

export async function checkDuplicateVersions(ctx, report, claimed) {
  if (!claimed.length) {
    report.fact('занятость', 'новых версий нет — дубли не искались')
    return
  }
  const branches = (ctx.git.try('for-each-ref', '--format=%(refname:short)', 'refs/heads') || '')
    .split('\n').filter(Boolean)
  const localChecked = branches.filter((branch) => branch !== ctx.branch).length
  const taken = new Map() // version -> [владельцы]
  for (const item of claimed) {
    const owners = taken.get(item.version) || []
    for (const branch of branches) {
      if (branch === ctx.branch) continue
      if (ctx.git.ok('merge-base', '--is-ancestor', branch, ctx.base)) continue
      const json = readJsonGit(ctx.git, branch, `projects/${item.project}/package.json`)
      if (json && json.version === item.version) owners.push(`ветка \`${branch}\``)
    }
    taken.set(item.version, owners)
  }

  let networkNote = 'открытые PR не проверены (--network)'
  if (ctx.opts.network) {
    const remote = ctx.git.try('remote', 'get-url', 'origin')
    const parsed = parseRemote(remote)
    const token = resolveToken(ctx)
    if (!parsed) {
      report.warn('не разобрал origin — открытые PR не проверены')
    } else if (!token) {
      report.warn('токен GitHub не найден — открытые PR не проверены (локальный режим)')
    } else {
      try {
        const pulls = await ghApi(ctx, `/repos/${parsed.owner}/${parsed.repo}/pulls?state=open&per_page=100`, token)
        let seen = 0
        for (const pr of Array.isArray(pulls) ? pulls : []) {
          const ref = pr && pr.head ? pr.head.ref : null
          const sha = pr && pr.head ? pr.head.sha : null
          if (!ref || ref === ctx.branch) continue
          for (const item of claimed) {
            const raw = await ghApi(
              ctx,
              `/repos/${parsed.owner}/${parsed.repo}/contents/projects/${item.project}/package.json?ref=${sha}`,
              token,
              'application/vnd.github.raw',
            )
            let json = null
            try { json = JSON.parse(raw) } catch { json = null }
            if (json && json.version === item.version) {
              const owners = taken.get(item.version) || []
              if (!owners.some((owner) => owner.includes('#' + pr.number))) {
                owners.push(`PR #${pr.number} (\`${ref}\`)`)
              }
              taken.set(item.version, owners)
            }
            seen += 1
          }
        }
        networkNote = `проверено PR: ${seen}`
      } catch (error) {
        report.warn('GitHub API недоступен — открытые PR не проверены: ' + error.message)
      }
    }
  }

  for (const item of claimed) {
    const owners = taken.get(item.version) || []
    if (owners.length) {
      report.error(
        `версия ${item.project} ${item.version} уже занята: ${owners.join(', ')} — ` +
        'выберите другую; если та ветка уже не нужна, удалите её',
      )
    }
  }
  const free = claimed.filter((item) => !(taken.get(item.version) || []).length)
  if (free.length) {
    report.fact(
      'занятость',
      `${free.map((item) => item.version).join(', ')} свободны; ` +
      `ветки: ${localChecked}, ${networkNote}`,
    )
  }
}

// --- проверка 3: T-ID ------------------------------------------------------

export function extractIds(text) {
  const ids = []
  // Строки тестов — три колонки (`| ID | Шаги | Ожидаемо |`). Двухколоночные
  // таблицы-справочники («Опасные тесты») перечисляют уже занятые ID: это ссылки,
  // и они не должны ни дублировать ID, ни скрывать разделы, идущие ниже.
  for (const line of String(text).split('\n')) {
    const match = /^\|\s*(T-\d+(?:\.\d+)?)\s*\|[^|]*\|[^|]*\|/.exec(line)
    if (match) ids.push(match[1])
  }
  return ids
}

function majorOf(id) {
  return Number.parseInt(String(id).slice(2).split('.')[0], 10)
}

function formatRange(start, count) {
  return `T-${start}…T-${start + count - 1}`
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
    const match = /^\|\s*BT-0([1-6])\s*\|[^|]*\|\s*(\d+)\s*\|/.exec(line)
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
    ['реестр BT-01…BT-06', countRegistryGroups(registry)],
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
