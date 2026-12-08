#!/usr/bin/env node
/**
 * @file scripts/worktree-gc.mjs
 * @role Уборка доказанно влитых деревьев и веток: dry-run по умолчанию, `--apply`
 *       удаляет, `--json` — для скриптов. Чужое незавершённое не трогает.
 * @exports main, plan, parseArgs
 *
 * Критерий «влито» (по ТЗ parallel-sessions-hardening):
 *   ветки **нет на `origin`** (squash-мерж не виден в `git branch --merged`) —
 *   и при этом она **была запушена** (настроен upstream), либо её вершина уже
 *   в `origin/main`, либо PR merged. Ветка, ни разу не пушенная, — не влита:
 *   это чужая незавершённая работа, её оставляем.
 *
 * Никогда не трогает:
 *   - `.agents/worktrees/*` (там живут не сессионные деревья);
 *   - деревья с незакоммиченными файлами;
 *   - ветки, которые ещё есть на `origin` (открытый PR или чужая работа).
 *
 * `--apply` пишет след в `docs/history/worktree-gc-<YYYY-MM>.md`.
 * Вызов из preflight — только `--list`/предупреждение, без удаления.
 *
 * Использование:
 *   node scripts/worktree-gc.mjs            # dry-run: что удалил бы (--dry-run — то же явно)
 *   node scripts/worktree-gc.mjs --apply    # удалить деревья и локальные ветки
 *   node scripts/worktree-gc.mjs --json     # машиночитаемо
 *   node scripts/worktree-gc.mjs --repo <путь> --no-network --branch-prefix ps3-
 *
 * Код возврата: 0 — ок (есть что убрать или нечего), 1 — ошибка выполнения.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')

export function parseArgs(argv) {
  const opts = {
    apply: false, json: false, list: false, fetch: true, network: true,
    repo: DEFAULT_REPO, base: 'origin/main', prefix: null, help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--apply': opts.apply = true; break
      case '--dry-run': opts.apply = false; break
      case '--json': opts.json = true; break
      case '--list': opts.list = true; break
      case '--no-fetch': opts.fetch = false; break
      case '--no-network': opts.network = false; break
      case '--help': case '-h': opts.help = true; break
      case '--base': {
        const value = argv[i + 1]
        if (!value) throw new Error('--base без значения')
        opts.base = value; i += 1; break
      }
      case '--prefix': {
        const value = argv[i + 1]
        if (!value) throw new Error('--prefix без значения')
        opts.prefix = value; i += 1; break
      }
      case '--repo': {
        const value = argv[i + 1]
        if (!value) throw new Error('--repo без значения')
        opts.repo = resolve(value); i += 1; break
      }
      default: throw new Error('неизвестный аргумент: ' + arg)
    }
  }
  return opts
}

function makeGit(repo) {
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
  }
}

function parseRemote(remote) {
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote || '')
  return match ? { owner: match[1], repo: match[2] } : null
}

function resolveToken(git) {
  if (process.env.GH_TOKEN && process.env.GH_TOKEN.trim()) return process.env.GH_TOKEN.trim()
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) return process.env.GITHUB_TOKEN.trim()
  const common = git.try('rev-parse', '--path-format=absolute', '--git-common-dir')
  if (!common) return null
  try {
    const token = readFileSync(join(dirname(common), 'secrets', 'gh-token'), 'utf8').trim()
    return token || null
  } catch { return null }
}

function readWorktrees(git) {
  const raw = git.try('worktree', 'list', '--porcelain') || ''
  const items = []
  let current = null
  for (const line of raw.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (current) items.push(current)
      current = { path: line.slice('worktree '.length), branch: null, head: null, bare: false }
    } else if (current && line.startsWith('HEAD ')) {
      current.head = line.slice(5)
    } else if (current && line.startsWith('branch ')) {
      current.branch = line.slice('branch '.length).replace(/^refs\/heads\//, '')
    } else if (current && line === 'bare') {
      current.bare = true
    } else if (current && line === 'detached') {
      current.branch = null
    }
  }
  if (current) items.push(current)
  return items
}

/** true — ветка на origin, false — нет, null — не смог проверить (сеть/чужое). */
function onOrigin(git, branch, network) {
  if (!network) {
    // После fetch --prune локальная ссылка origin/<ветка> отражает origin.
    return Boolean(git.try('rev-parse', '--verify', '-q', 'refs/remotes/origin/' + branch))
  }
  try {
    execFileSync('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/' + branch], {
      cwd: git.repo, stdio: 'ignore', timeout: 15000,
    })
    return true
  } catch (error) {
    return error && error.status !== undefined ? false : null
  }
}

function wasPushed(git, branch) {
  // Не «есть upstream», а «upstream — это та же ветка»: `worktree add -b x ... origin/main`
  // тоже ставит upstream (на main), но такая ветка ни разу не пушена.
  const mergeRef = git.try('config', '--get', `branch.${branch}.merge`)
  if (mergeRef === 'refs/heads/' + branch) return true
  return Boolean(git.try('rev-parse', '--verify', '-q', `refs/remotes/origin/${branch}`))
}

function isMerged(git, branch, base) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', 'refs/heads/' + branch, base], {
      cwd: git.repo, stdio: 'ignore',
    })
    return true
  } catch {
    return false
  }
}

async function prState(ownerRepo, token, branch) {
  if (!ownerRepo || !token) return null
  try {
    const res = await fetch(
      `https://api.github.com/repos/${ownerRepo.owner}/${ownerRepo.repo}/pulls?state=all&head=${ownerRepo.owner}:${encodeURIComponent(branch)}&per_page=10`,
      {
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'stratum-worktree-gc',
        },
        signal: AbortSignal.timeout(8000),
      },
    )
    if (!res.ok) return null
    const list = await res.json()
    if (!Array.isArray(list) || !list.length) return { state: 'none', number: null }
    const merged = list.find((pr) => pr.merged_at)
    if (merged) return { state: 'merged', number: merged.number }
    const open = list.find((pr) => pr.state === 'open')
    if (open) return { state: 'open', number: open.number }
    return { state: 'closed', number: list[0].number }
  } catch {
    return null
  }
}

/** Решение по одному дереву: удалять или нет и почему. */
export async function plan({ git, base, network, token, ownerRepo, prefix }) {
  const trees = readWorktrees(git)
  const mainTree = trees[0] || { path: git.try('rev-parse', '--show-toplevel') }
  const out = []
  for (const tree of trees) {
    if (tree.path === mainTree.path) continue
    const entry = { path: tree.path, branch: tree.branch, head: tree.head, action: 'keep', reason: '' }
    out.push(entry)

    if (tree.bare) { entry.reason = 'bare-репозиторий'; continue }
    if (tree.path.includes('/.agents/worktrees/') || tree.path.includes('/.agents/worktrees')) {
      entry.reason = '.agents/worktrees — не сессионное дерево'; continue
    }
    if (!tree.branch) { entry.reason = 'detached HEAD — чья-то проверка'; continue }
    if (tree.branch === 'main') { entry.reason = 'ветка main'; continue }
    if (prefix && !tree.branch.startsWith(prefix)) {
      entry.reason = `ветка вне префикса ${prefix}`; continue
    }
    const dirty = (git.try('-C', tree.path, 'status', '--porcelain') || '').trim()
    if (dirty) { entry.reason = 'есть незакоммиченные файлы'; continue }

    const where = onOrigin(git, tree.branch, network)
    if (where === true) {
      entry.reason = 'ветка ещё на origin — открытый PR или чужая работа'
      continue
    }
    if (where === null) {
      entry.reason = 'origin недоступен — не проверял, оставляю'
      continue
    }
    const merged = isMerged(git, tree.branch, base)
    if (!merged && !wasPushed(git, tree.branch)) {
      entry.reason = 'ветка ни разу не пушена — незавершённая работа'
      continue
    }
    let pr = null
    if (network) pr = await prState(ownerRepo, token, tree.branch)
    if (pr && pr.state === 'closed') {
      entry.reason = `PR #${pr.number} закрыт без мержа — оставить`
      continue
    }

    entry.action = 'remove'
    entry.reason = merged
      ? 'влита в ' + base + ', ветки на origin нет'
      : 'ветки нет на origin (squash-мерж), была запушена'
    if (pr && pr.state === 'merged') entry.reason = `PR #${pr.number} merged`
  }
  return { trees, mainTree: mainTree.path, entries: out }
}

function historyPath(repo, date = new Date()) {
  const month = date.toISOString().slice(0, 7)
  return join(repo, 'docs', 'history', `worktree-gc-${month}.md`)
}

function writeTrace(repo, removed, left, date = new Date()) {
  const file = historyPath(repo, date)
  const stamp = date.toISOString().slice(0, 10)
  mkdirSync(dirname(file), { recursive: true })
  if (!existsSync(file)) {
    appendFileSync(file, '# Уборка деревьев: журнал\n\n' +
      'Пишется `node scripts/worktree-gc.mjs --apply`; одна строка на дерево.\n\n' +
      '| Дата | Дерево | Ветка | Что | Почему |\n|---|---|---|---|---|\n')
  }
  for (const item of removed) {
    appendFileSync(file, `| ${stamp} | \`${item.path}\` | \`${item.branch}\` | удалено | ${item.reason} |\n`)
  }
  for (const item of left) {
    appendFileSync(file, `| ${stamp} | \`${item.path}\` | \`${item.branch || '—'}\` | оставлено | ${item.reason} |\n`)
  }
  return file
}

// --- вывод -----------------------------------------------------------------

function render(result, opts) {
  if (opts.json) {
    return JSON.stringify({ apply: opts.apply, ...result }, null, 2)
  }
  const lines = []
  const remove = result.entries.filter((item) => item.action === 'remove')
  const keep = result.entries.filter((item) => item.action !== 'remove')
  lines.push('== worktree-gc: ' + (opts.apply ? 'уборка (--apply)' : 'dry-run — ничего не удаляю'))
  for (const item of remove) {
    lines.push(`   ✗ ${item.path} — \`${item.branch}\`: ${item.reason}`)
  }
  for (const item of keep) {
    lines.push(`   · ${item.path} — \`${item.branch || '—'}\`: оставлено (${item.reason})`)
  }
  if (!remove.length) lines.push('   убирать нечего')
  else if (!opts.apply) lines.push('   повторить с --apply, чтобы убрать')
  return lines.join('\n')
}

// --- main ------------------------------------------------------------------

const HELP = `Уборка влитых деревьев и веток (docs/parallel-sessions.md)

  node scripts/worktree-gc.mjs            dry-run: что удалил бы
  node scripts/worktree-gc.mjs --apply    удалить деревья и локальные ветки
  node scripts/worktree-gc.mjs --json     машиночитаемо
  node scripts/worktree-gc.mjs --list     только имена деревьев-кандидатов (preflight)

  --no-fetch    не делать git fetch origin
  --no-network  не спрашивать GitHub про PR (только локальные признаки)
  --prefix <p>  трогать только ветки с префиксом
  --repo <путь> фикстуры

Никогда не трогает .agents/worktrees/*, грязные деревья и ветки, которые
ещё есть на origin. След — docs/history/worktree-gc-<YYYY-MM>.md.`

export async function main(argv = process.argv.slice(2)) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 1
  }
  if (opts.help) { console.log(HELP); return 0 }

  const git = makeGit(opts.repo)
  if (!git.try('rev-parse', '--show-toplevel')) {
    console.error('ошибка: не git-репозиторий: ' + opts.repo)
    return 1
  }
  if (opts.fetch) {
    try { gitRawFetch(opts.repo) } catch { /* нет сети — локальные признаки остаются */ }
  }
  const base = opts.base
  if (!git.try('rev-parse', '--verify', '-q', base)) {
    console.error('ошибка: нет базы ' + base)
    return 1
  }

  const ownerRepo = parseRemote(git.try('remote', 'get-url', 'origin'))
  const token = opts.network ? resolveToken(git) : null
  const result = await plan({
    git, base, network: opts.network, token, ownerRepo, prefix: opts.prefix,
  })
  const remove = result.entries.filter((item) => item.action === 'remove')
  const keep = result.entries.filter((item) => item.action !== 'remove')

  if (opts.list) {
    for (const item of remove) console.log(item.path + '\t' + item.branch)
    return 0
  }

  console.log(render(result, opts))
  if (!opts.apply) return 0

  const removed = []
  for (const item of remove) {
    try {
      gitRaw(opts.repo, 'worktree', 'remove', item.path)
      gitRaw(opts.repo, 'branch', '-D', item.branch)
      removed.push(item)
      console.log('   удалено: ' + item.path + ' (' + item.branch + ')')
    } catch (error) {
      console.error('   не удалось убрать ' + item.path + ': ' + String(error.stderr || error.message).trim())
    }
  }
  if (removed.length) {
    const file = writeTrace(opts.repo, removed, keep)
    console.log('след: ' + file.replace(opts.repo + '/', ''))
  }
  return 0
}

function gitRaw(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function gitRawFetch(repo) {
  return execFileSync('git', ['fetch', '--quiet', '--prune', 'origin'], {
    cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main()
  process.exit(code)
}
