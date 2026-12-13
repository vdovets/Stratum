#!/usr/bin/env node
/**
 * @file scripts/lib/claims.mjs
 * @role Единый расчёт «что занято»: версии проектов и T-ID из `main`, локальных
 *       незалитых веток и открытых PR. Один расчёт на двоих — guard и claim.
 * @exports makeGit, parseVersion, semverCompare, nextPatch, nextMinor, maxVersion,
 *          nextFreeVersion, extractIds, maxTestId, formatRange, resolveToken,
 *          parseRemote, ghApi, collectClaims
 *
 * Зачем: до 08.12 «занято/нет» считал только guard, и версию узнавали глазами
 * после PR. Коллизия 07.12 (ветка взяла 1.12.0 при 1.13.0 в main и PR) стоила
 * переделки. Теперь `scripts/claim.mjs` спрашивает до работы, а guard проверяет
 * после — **одними и теми же функциями**, чтобы ответы не расходились.
 *
 * Источники истины (все три читаются здесь):
 *   1. база (`origin/main`) — что уже выложено;
 *   2. локальные ветки, не влитые в базу — «незалитая претензия»;
 *   3. открытые PR (GitHub API, только при `--network` и токене) — претензия,
 *      которой ещё нет в локальном клоне.
 *
 * Кто «рядом» — печатает вызывающая сторона; этот модуль ничего не пишет
 * и ничего не занимает: претензия — это PR с этим числом.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const DEFAULT_API = 'https://api.github.com'
const GITHUB_DATE = '2022-11-28'
const PROJECT_FILE = 'package.json'
const TEST_PLAN = 'docs/tgbridge-test-plan.md'

// --- git без шума ----------------------------------------------------------

export function makeGit(repo) {
  return {
    repo,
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

// --- версии ----------------------------------------------------------------

export function parseVersion(value) {
  const [core, prerelease] = String(value).split('-', 2)
  const nums = core.split('.').map(Number)
  return { nums, prerelease: prerelease || '' }
}
/** Сравнение prerelease по semver: rc.9 < rc.10, alpha < alpha.1, числа — числом. */
function comparePrerelease(a, b) {
  const left = String(a).split('.')
  const right = String(b).split('.')
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const x = left[i]
    const y = right[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny) {
      const delta = Number(x) - Number(y)
      if (delta !== 0) return delta < 0 ? -1 : 1
      continue
    }
    if (nx) return -1
    if (ny) return 1
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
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
  return comparePrerelease(pa.prerelease, pb.prerelease)
}

export function nextPatch(version) {
  const [major, minor, patch] = String(version).split('-')[0].split('.').map(Number)
  return `${major}.${minor}.${(Number.isFinite(patch) ? patch : 0) + 1}`
}

/** Следующий релизный MINOR — как выпускаются релизы tgbridge (1.13.0 → 1.14.0). */
export function nextMinor(version) {
  const [major, minor] = String(version).split('-')[0].split('.').map(Number)
  return `${Number.isFinite(major) ? major : 0}.${(Number.isFinite(minor) ? minor : 0) + 1}.0`
}

/** Наибольшая версия из списка (semver), либо null. */
export function maxVersion(values = []) {
  let best = null
  for (const value of values) {
    if (value === null || value === undefined) continue
    if (!best || semverCompare(String(value), best) > 0) best = String(value)
  }
  return best
}

/** Следующая свободная версия: MINOR от максимума «main + чужие претензии». */
export function nextFreeVersion({ baseVersion = null, occupied = [] } = {}) {
  const top = maxVersion([baseVersion, ...occupied])
  if (!top) return null
  return nextMinor(top)
}

// --- T-ID ------------------------------------------------------------------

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

/** Старший номер T-ID (`T-143` → 143), либо null. */
export function maxTestId(ids = []) {
  let top = null
  for (const id of ids) {
    const value = Number.parseInt(String(id).slice(2).split('.')[0], 10)
    if (!Number.isFinite(value)) continue
    if (top === null || value > top) top = value
  }
  return top
}

export function formatRange(start, count) {
  return count <= 1 ? `T-${start}` : `T-${start}…T-${start + count - 1}`
}

// --- GitHub ----------------------------------------------------------------

export function resolveToken(git) {
  if (process.env.GH_TOKEN && process.env.GH_TOKEN.trim()) return process.env.GH_TOKEN.trim()
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) return process.env.GITHUB_TOKEN.trim()
  let common = null
  try { common = git.try('rev-parse', '--path-format=absolute', '--git-common-dir') } catch { common = null }
  if (!common) return null
  try {
    const token = readFileSync(join(dirname(common), 'secrets', 'gh-token'), 'utf8').trim()
    return token || null
  } catch { return null }
}

export function parseRemote(remote) {
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote || '')
  return match ? { owner: match[1], repo: match[2] } : null
}

export async function ghApi(path, token, accept = 'application/vnd.github+json') {
  const api = (process.env.GITHUB_API_URL || DEFAULT_API).replace(/\/$/, '')
  const res = await fetch(api + path, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: accept,
      'X-GitHub-Api-Version': GITHUB_DATE,
      'User-Agent': 'stratum-claims',
    },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return accept.includes('raw') ? res.text() : res.json()
}

// --- чтение из git ---------------------------------------------------------

/** Версия из рабочего дерева: снимок собирают до коммита, HEAD ещё старый. */
function readWorkingVersion(repo, project) {
  try {
    const raw = readFileSync(join(repo, 'projects', project, PROJECT_FILE), 'utf8')
    const version = JSON.parse(raw).version
    return version ? String(version) : null
  } catch {
    return null
  }
}

function readProjectVersion(git, ref, project) {
  const raw = git.try('show', `${ref}:projects/${project}/${PROJECT_FILE}`)
  if (!raw) return null
  try {
    const version = JSON.parse(raw).version
    return version ? String(version) : null
  } catch { return null }
}

function readTestPlan(git, ref) {
  return git.try('show', `${ref}:${TEST_PLAN}`)
}

function projectsWithPackage(repo) {
  try {
    const dir = join(repo, 'projects')
    if (!existsSync(dir)) return []
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, PROJECT_FILE)))
      .map((entry) => entry.name)
  } catch { return [] }
}

// --- сбор «кто рядом» ------------------------------------------------------

/**
 * Собрать занятые версии и T-ID из базы, локальных веток и (по сети) открытых PR.
 *
 * @param {object} params
 * @param {object} params.git — makeGit(repo)
 * @param {string} params.repo — корень репозитория
 * @param {string} params.base — ref базы (origin/main или main)
 * @param {string|null} [params.branch] — своя ветка: её претензия «своя», не чужая
 * @param {string[]|null} [params.projects] — проекты; по умолчанию все с package.json
 * @param {boolean} [params.network] — читать открытые PR (нужен токен)
 * @param {string|null} [params.token] — токен GitHub
 * @param {{owner: string, repo: string}|null} [params.ownerRepo] — куда идти за PR
 * @returns {Promise<object>} { projects, testIds, warnings, networkNote, counts }
 */
export async function collectClaims({
  git, repo, base, branch = null, projects = null, network = false,
  token = null, ownerRepo = null,
}) {
  const list = projects && projects.length ? projects : projectsWithPackage(repo)
  const warnings = []
  const result = {
    warnings,
    base,
    branch,
    projects: {},
    testIds: { baseMax: null, ownMax: null, occupied: [] },
    counts: { branches: 0, pulls: 0 },
    networkNote: network ? 'открытые PR проверены' : 'открытые PR не проверены (--network)',
  }

  // 1. База: что уже выложено.
  for (const project of list) {
    result.projects[project] = {
      baseVersion: readProjectVersion(git, base, project),
      // Версия в этом коммите (HEAD): после мержа станет версией main. Снимок
      // портала сверяется с ней, а не с базой — иначе PR с поднятой версией
      // проходит проверку, а main краснеет после мержа (инцидент 2026-12-09).
      // Рабочее дерево важнее HEAD: снимок собирают до коммита, и старая база в нём
      // давала два красных прогона CI даром (падение 13.12). В CI дерево = коммит.
      headVersion: readWorkingVersion(repo, project) ?? readProjectVersion(git, 'HEAD', project),
      ownVersion: branch ? readProjectVersion(git, branch, project) : null,
      occupied: [],
    }
  }
  const basePlan = readTestPlan(git, base)
  result.testIds.baseMax = basePlan === null ? null : maxTestId(extractIds(basePlan))
  if (branch) {
    const ownPlan = readTestPlan(git, branch)
    result.testIds.ownMax = ownPlan === null ? null : maxTestId(extractIds(ownPlan))
  }

  // 2. Локальные ветки, не влитые в базу.
  const branches = (git.try('for-each-ref', '--format=%(refname:short)', 'refs/heads') || '')
    .split('\n').filter(Boolean)
  for (const name of branches) {
    if (name === branch) continue
    if (git.ok('merge-base', '--is-ancestor', name, base)) continue
    result.counts.branches += 1
    for (const project of list) {
      const version = readProjectVersion(git, name, project)
      if (!version) continue
      result.projects[project].occupied.push({ version, owner: `ветка \`${name}\``, ref: name })
    }
    const plan = readTestPlan(git, name)
    const top = plan === null ? null : maxTestId(extractIds(plan))
    if (top !== null) result.testIds.occupied.push({ max: top, owner: `ветка \`${name}\``, ref: name })
  }

  // 3. Открытые PR: версия в голове PR (sha), которой может не быть локально.
  if (network) {
    if (!ownerRepo) {
      warnings.push('не разобрал origin — открытые PR не проверены')
    } else if (!token) {
      warnings.push('токен GitHub не найден — открытые PR не проверены (локальный режим)')
    } else {
      try {
        const pulls = await ghApi(
          `/repos/${ownerRepo.owner}/${ownerRepo.repo}/pulls?state=open&per_page=100`, token,
        )
        const prs = Array.isArray(pulls) ? pulls : []
        for (const pr of prs) {
          const ref = pr && pr.head ? pr.head.ref : null
          const sha = pr && pr.head ? pr.head.sha : null
          if (!ref || ref === branch || !sha) continue
          let seen = false
          for (const project of list) {
            try {
              const raw = await ghApi(
                `/repos/${ownerRepo.owner}/${ownerRepo.repo}/contents/projects/${project}/${PROJECT_FILE}?ref=${sha}`,
                token, 'application/vnd.github.raw',
              )
              const version = JSON.parse(raw).version
              if (version) {
                result.projects[project].occupied.push({
                  version: String(version), owner: `PR #${pr.number} (\`${ref}\`)`, ref,
                })
                seen = true
              }
            } catch { /* нет файла в PR — это не претензия */ }
          }
          try {
            const raw = await ghApi(
              `/repos/${ownerRepo.owner}/${ownerRepo.repo}/contents/${TEST_PLAN}?ref=${sha}`,
              token, 'application/vnd.github.raw',
            )
            const top = maxTestId(extractIds(raw))
            if (top !== null) {
              result.testIds.occupied.push({ max: top, owner: `PR #${pr.number} (\`${ref}\`)`, ref })
            }
          } catch { /* нет плана тестов в PR */ }
          if (seen) result.counts.pulls += 1
        }
        result.networkNote = `проверено PR: ${result.counts.pulls}`
      } catch (error) {
        warnings.push('GitHub API недоступен — открытые PR не проверены: ' + error.message)
      }
    }
  }

  return result
}
