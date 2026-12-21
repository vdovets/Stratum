#!/usr/bin/env node
/**
 * @file scripts/gh-merge.mjs
 * @role Слить открытый PR squash-коммитом, когда авто-мерж выключен настройкой
 *       репозитория. Дополняет gh-pr.mjs (тот открывает PR и включает авто-мерж);
 *       этот жмёт «Squash and merge» сразу после зелёных проверок.
 *       Токен — <основное дерево>/secrets/gh-token (как в gh-pr.mjs); не печатается.
 * @usage node scripts/gh-merge.mjs --pr <номер> [--repo owner/name] [--check]
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const git = (...a) => {
  try {
    return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
if (!common) {
  console.error('ошибка: не git-репозиторий')
  process.exit(2)
}
const mainTree = dirname(common)
const tokenFile = join(mainTree, 'secrets', 'gh-token')
const token = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''
if (!token) {
  console.error('ошибка: нет токена ' + tokenFile + ' — мерж невозможен')
  process.exit(2)
}

const argv = process.argv.slice(2)
const value = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : ''
}
const prNumber = value('--pr')
const repoArg = value('--repo')
const checkOnly = argv.includes('--check')
if (!prNumber || !/^\d+$/.test(prNumber)) {
  console.error('использование: node scripts/gh-merge.mjs --pr <номер> [--repo owner/name] [--check]')
  process.exit(2)
}

const remote = git('remote', 'get-url', 'origin')
const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/)
const owner = repoArg ? repoArg.split('/')[0] : (m ? m[1] : '')
const repo = repoArg ? repoArg.split('/')[1] : (m ? m[2] : '')
if (!owner || !repo) {
  console.error('ошибка: origin не GitHub и --repo не задан')
  process.exit(2)
}

const API = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '')
const headers = {
  Authorization: 'Bearer ' + token,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'stratum-gh-merge',
}

const pull = async () => {
  const res = await fetch(`${API}/repos/${owner}/${repo}/pulls/${prNumber}`, { headers, signal: AbortSignal.timeout(15000) })
  return res.ok ? res.json() : null
}

const pr = await pull()
if (!pr) {
  console.error('ошибка: PR не найден')
  process.exit(2)
}
if (pr.merged) {
  console.log(`PR #${prNumber} уже влит: ${pr.merge_commit_sha}`)
  process.exit(0)
}
console.log(`PR #${prNumber}: ${pr.state}, mergeable_state: ${pr.mergeable_state}`)
if (checkOnly) process.exit(0)

if (pr.mergeable_state !== 'clean') {
  console.error('ошибка: mergeable_state ' + pr.mergeable_state + ' — проверки не зелёные или ветка отстала; мерж не выполнен')
  process.exit(1)
}

const res = await fetch(`${API}/repos/${owner}/${repo}/pulls/${prNumber}/merge`, {
  method: 'PUT',
  headers,
  signal: AbortSignal.timeout(15000),
  body: JSON.stringify({ merge_method: 'squash', commit_title: pr.title }),
})
if (res.ok) {
  const j = await res.json()
  console.log(`влито: PR #${prNumber} squash ${j.sha} → https://github.com/${owner}/${repo}/pull/${prNumber}`)
  process.exit(0)
}
const err = await res.json().catch(() => ({}))
console.error(`ошибка мержа (HTTP ${res.status}): ${err.message || 'неизвестно'}`)
process.exit(1)
