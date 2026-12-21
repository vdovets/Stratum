#!/usr/bin/env node
/**
 * @file scripts/gh-settings.mjs
 * @role Включить/выключить настройку «Allow auto-merge» репозитория GitHub по API.
 *       Нужен, когда авто-мерж выключен (проверка GH-04, docs/github-rules.md)
 *       и gh-pr.mjs отвечает «проверьте Settings → General → Allow auto-merge».
 *       Токен — <основное дерево>/secrets/gh-token (как в gh-pr.mjs); не печатается.
 * @usage node scripts/gh-settings.mjs --allow-automerge on|off [--repo owner/name]
 *        node scripts/gh-settings.mjs --check [--repo owner/name]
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
  console.error('ошибка: нет токена ' + tokenFile)
  process.exit(2)
}

const argv = process.argv.slice(2)
const value = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : ''
}
const repoArg = value('--repo')
const settingArg = value('--allow-automerge')
const checkOnly = argv.includes('--check')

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
  'User-Agent': 'stratum-gh-settings',
}

const current = async () => {
  const res = await fetch(`${API}/repos/${owner}/${repo}`, { headers, signal: AbortSignal.timeout(15000) })
  if (!res.ok) {
    console.error(`ошибка чтения настроек (HTTP ${res.status})`)
    process.exit(1)
  }
  const j = await res.json()
  return Boolean(j.allow_auto_merge)
}

const on = await current()
console.log(`${owner}/${repo}: allow_auto_merge = ${on}`)
if (checkOnly) process.exit(0)

if (settingArg !== 'on' && settingArg !== 'off') {
  console.error('использование: node scripts/gh-settings.mjs --allow-automerge on|off [--repo owner/name]')
  process.exit(2)
}
const want = settingArg === 'on'
if (want === on) {
  console.log('настройка уже в нужном состоянии')
  process.exit(0)
}

const res = await fetch(`${API}/repos/${owner}/${repo}`, {
  method: 'PATCH',
  headers,
  signal: AbortSignal.timeout(15000),
  body: JSON.stringify({ allow_auto_merge: want }),
})
if (!res.ok) {
  const err = await res.json().catch(() => ({}))
  console.error(`ошибка изменения настройки (HTTP ${res.status}): ${err.message || 'неизвестно'} — нужен admin-токен`)
  process.exit(1)
}
const after = await current()
console.log(`включено: allow_auto_merge = ${after}`)
