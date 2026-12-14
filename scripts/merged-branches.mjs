#!/usr/bin/env node
/**
 * @file scripts/merged-branches.mjs
 * @role Какие ветки уже влиты — по PR, а не по предку: squash-мерж не делает
 *       ветку предком `main`, поэтому `git merge-base --is-ancestor` (и
 *       `git branch --merged`) её не видят, и деревья копятся (находка
 *       Навигатора 14.12: из 69 деревьев preflight помечал одно).
 *
 * Один-два запроса к GitHub на весь репозиторий (закрытые PR, по 100 на
 * страницу), затем сопоставление по `head.ref`. Без токена и сети — честный
 * отказ: «проверить нельзя», а не «не влита».
 *
 * @usage node scripts/merged-branches.mjs [--json] [--pages 3] [--repo owner/name]
 * @exports mergeMap, parseClosedPrs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Из закрытых PR собрать карту «ветка → влита/закрыта без мержа».
 * @param {Array<{merged_at?: string|null, head?: {ref?: string}}>} prs
 * @returns {Map<string, 'merged'|'closed'>}
 */
export function mergeMap(prs = []) {
  const map = new Map()
  for (const pr of Array.isArray(prs) ? prs : []) {
    const branch = String((pr && pr.head && pr.head.ref) || '').trim()
    if (!branch) continue
    const state = pr.merged_at ? 'merged' : 'closed'
    // Мерж важнее закрытия: у ветки мог быть закрытый PR и потом влитый.
    if (map.get(branch) === 'merged') continue
    map.set(branch, state)
  }
  return map
}

/** Разбор ответа GitHub: массив PR (или объект с ошибкой). */
export function parseClosedPrs(raw) {
  if (Array.isArray(raw)) return raw
  if (raw && Array.isArray(raw.items)) return raw.items
  return []
}

function mainCheckout() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return resolve(common, '..')
  } catch {
    return process.cwd()
  }
}

function tokenFromFiles() {
  const root = mainCheckout()
  const candidates = [
    resolve(process.cwd(), 'secrets', 'gh-token'),
    resolve(root, 'secrets', 'gh-token'),
  ]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    const value = readFileSync(file, 'utf8').trim()
    if (value) return value
  }
  return ''
}

function repoFromGit() {
  try {
    const url = execFileSync('git', ['config', '--get', 'remote.origin.url'], { encoding: 'utf8' }).trim()
    const match = /github\.com[:/]([^/]+)\/([^/\s.]+)/.exec(url)
    return match ? match[1] + '/' + match[2] : ''
  } catch {
    return ''
  }
}

async function fetchClosed(ownerRepo, token, pages) {
  const prs = []
  for (let page = 1; page <= pages; page += 1) {
    const url = `https://api.github.com/repos/${ownerRepo}/pulls?state=closed&per_page=100&page=${page}&sort=updated&direction=desc`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'stratum-merged-branches' },
    })
    if (!res.ok) throw new Error(`GitHub ${res.status}`)
    const batch = parseClosedPrs(await res.json())
    prs.push(...batch)
    if (batch.length < 100) break
    if (page === pages && pages < 20) console.error('merged-branches: страниц мало — часть старых PR не проверена')
  }
  return prs
}

async function main(argv = process.argv.slice(2)) {
  const json = argv.includes('--json')
  const pagesIndex = argv.indexOf('--pages')
  const pages = pagesIndex >= 0 && argv[pagesIndex + 1] ? Number(argv[pagesIndex + 1]) : 20
  const repoIndex = argv.indexOf('--repo')
  const ownerRepo = repoIndex >= 0 && argv[repoIndex + 1] ? argv[repoIndex + 1] : repoFromGit()
  const token = tokenFromFiles()

  if (!ownerRepo || !token) {
    console.error('не проверить: ' + (!ownerRepo ? 'нет owner/repo' : 'нет токена GitHub') + ' — считайте «неизвестно», а не «не влита»')
    if (json) console.log(JSON.stringify({ ok: false, reason: 'нет данных', merged: [], closed: [] }))
    return 2
  }

  let prs = []
  try {
    prs = await fetchClosed(ownerRepo, token, Math.max(1, Math.min(10, pages)))
  } catch (error) {
    console.error('не проверить: ' + error.message)
    if (json) console.log(JSON.stringify({ ok: false, reason: error.message, merged: [], closed: [] }))
    return 2
  }

  const map = mergeMap(prs)
  const merged = [...map.entries()].filter(([, state]) => state === 'merged').map(([branch]) => branch)
  const closed = [...map.entries()].filter(([, state]) => state === 'closed').map(([branch]) => branch)
  if (json) console.log(JSON.stringify({ ok: true, repo: ownerRepo, prs: prs.length, merged, closed }))
  else {
    for (const branch of merged) console.log(branch)
    if (!merged.length) console.error(`влитых веток не нашлось среди ${prs.length} закрытых PR`)
  }
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) main().then((code) => process.exit(code))
