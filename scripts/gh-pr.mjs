#!/usr/bin/env node
// Открыть PR для текущей ветки и включить авто-мерж (squash).
//
// Токен: <основное дерево>/secrets/gh-token (gitignored, 600). Значение никогда
// не печатается. Если токена нет — печатается ссылка compare, PR открывает владелец.
//
// Использование:
//   node scripts/gh-pr.mjs                 # docs/chore/journal — сразу авто-мерж
//   node scripts/gh-pr.mjs --auto          # авто-мерж для feat/fix тоже
//   node scripts/gh-pr.mjs --no-auto       # оставить мерж владельцу
//   node scripts/gh-pr.mjs --draft         # черновик
//   node scripts/gh-pr.mjs --title "feat: ..." --body "..."

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const argv = process.argv.slice(2)
const has = (flag) => argv.includes(flag)
const opt = (name, def) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}
const fail = (msg) => {
  console.error('ошибка: ' + msg)
  process.exit(1)
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()

let root, common
try {
  root = git('rev-parse', '--show-toplevel')
  common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
} catch {
  fail('не git-репозиторий')
}
const mainTree = dirname(common)
const branch = git('rev-parse', '--abbrev-ref', 'HEAD')

if (branch === 'main') fail('ветка main: PR делается из feat|fix|chore|docs/…')

const remote = git('remote', 'get-url', 'origin')
const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/)
if (!m) fail('не разобрал origin: ' + remote)
const [, owner, repo] = m

const tokenFile = join(mainTree, 'secrets', 'gh-token')
if (!existsSync(tokenFile)) {
  console.log('токена нет: ' + tokenFile)
  console.log('ссылка для PR: https://github.com/' + owner + '/' + repo +
    '/compare/main...' + encodeURIComponent(branch) + '?expand=1')
  process.exit(0)
}
const token = readFileSync(tokenFile, 'utf8').trim()
if (!token) fail('пустой токен: ' + tokenFile)

const base = opt('--base', 'main')
const title = opt('--title', git('log', '-1', '--format=%s'))
const localSha = git('rev-parse', 'HEAD')
const remoteSha = (git('ls-remote', 'origin', 'refs/heads/' + branch).split('\t')[0]) || ''
if (!remoteSha) fail('ветка не запушена: git push -u origin ' + branch)
if (remoteSha !== localSha) fail('origin/' + branch + ' не совпадает с локальным HEAD — сначала push')

const body = opt('--body',
  'Refs #\n\nСоздано `scripts/gh-pr.mjs`. Проверки — в CI; откат — revert squash-коммита.')

async function api(path, init = {}) {
  const res = await fetch('https://api.github.com' + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'stratum-gh-pr',
      ...(init.headers || {}),
    },
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* not json */ }
  return { status: res.status, json, text }
}

let pr = null
const created = await api(`/repos/${owner}/${repo}/pulls`, {
  method: 'POST',
  body: JSON.stringify({ title, head: branch, base, body, draft: has('--draft') }),
})
if (created.status === 201) {
  pr = created.json
} else if (created.status === 422 && /already exists/i.test(created.text)) {
  const list = await api(`/repos/${owner}/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)
  pr = Array.isArray(list.json) ? list.json[0] : null
}
if (!pr) fail('GitHub ответил ' + created.status + ': ' + (created.json?.message || created.text.slice(0, 200)))

console.log('PR #' + pr.number + ': ' + pr.html_url)

const auto = !has('--no-auto') && (has('--auto') || /^(docs|chore|journal)\//.test(branch))
if (auto) {
  const query = `mutation($id:ID!,$m:PullRequestMergeMethod!){` +
    `enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$m})` +
    `{pullRequest{number url autoMergeRequest{enabledAt}}}}`
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'stratum-gh-pr',
    },
    body: JSON.stringify({ query, variables: { id: pr.node_id, m: 'SQUASH' } }),
  })
  const json = await res.json()
  if (json.errors) {
    console.log('авто-мерж не включён: ' + json.errors.map((e) => e.message).join('; '))
    console.log('проверьте Settings → General → Allow auto-merge (docs/github-rules.md)')
  } else {
    console.log('авто-мерж включён: squash после зелёных проверок')
  }
} else {
  console.log('авто-мерж не включал: мерж за владельцем (--auto, если решено иначе)')
}
