#!/usr/bin/env node
// collab-metrics — измерения параллельной работы по GitHub и git.
//
// Зачем: спорить вкусами («нужен ли мерж-капитан») нечем, пока нет чисел.
// Считаем то, что видно и повторяется: время от PR до мержа, сколько раз PR
// переписывали (rebase/force-push), деревья и ветки, открытые PR без движения.
// Сравнение «до/после» — docs/reports/2026-12-09-parallel-metrics.md.
//
//   node scripts/collab-metrics.mjs            # markdown-блок
//   node scripts/collab-metrics.mjs --days 7   # окно, по умолчанию 3 дня
//   node scripts/collab-metrics.mjs --json     # машиночитаемо
//
// Токен — secrets/gh-token основного дерева; значение не печатается.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ARGS = process.argv.slice(2)
const AS_JSON = ARGS.includes('--json')
const DAYS = Number((ARGS[ARGS.indexOf('--days') + 1]) || 3) || 3
const OWNER = 'vdovets'
const REPO = 'Stratum'
const API = `https://api.github.com/repos/${OWNER}/${REPO}`
const STALE_PR_HOURS = 36

function mainTree() {
  try {
    const common = execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return dirname(common)
  } catch {
    return ROOT
  }
}

const MAIN = mainTree()
const tokenFile = join(MAIN, 'secrets', 'gh-token')
const TOKEN = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''

async function api(path) {
  const res = await fetch(API + path, {
    headers: {
      accept: 'application/vnd.github+json',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
  })
  if (res.status === 204) return null
  return res.json().catch(() => null)
}

function git(...args) {
  return execFileSync('git', ['-C', MAIN, ...args], { encoding: 'utf8' }).trim()
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

async function forcePushes(number) {
  const events = await api(`/issues/${number}/timeline?per_page=100`)
  return (Array.isArray(events) ? events : []).filter((e) => e.event === 'head_ref_force_pushed').length
}

async function main() {
  const since = new Date(Date.now() - DAYS * 86400000)
  const closed = await api('/pulls?state=closed&sort=updated&direction=desc&per_page=100')
  const merged = (Array.isArray(closed) ? closed : [])
    .filter((pr) => pr.merged_at && new Date(pr.merged_at) >= since)
  const mergeHours = merged.map((pr) =>
    (new Date(pr.merged_at).getTime() - new Date(pr.created_at).getTime()) / 3600000)

  let rebased = 0
  let rebaseEvents = 0
  for (const pr of merged) {
    const count = await forcePushes(pr.number)
    if (count) rebased += 1
    rebaseEvents += count
  }

  const open = await api('/pulls?state=open&per_page=100')
  const openPrs = Array.isArray(open) ? open : []
  const stale = openPrs.filter((pr) => {
    const when = pr.updated_at || pr.created_at
    return when && (Date.now() - new Date(when).getTime()) / 3600000 > STALE_PR_HOURS
  })

  const trees = git('worktree', 'list').split('\n').filter(Boolean).length - 1
  const localBranches = git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter(Boolean).length
  const remoteBranches = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin')
    .split('\n').filter((name) => name && !name.endsWith('/HEAD')).length

  const data = {
    takenAt: new Date().toISOString(),
    days: DAYS,
    merged: {
      count: merged.length,
      hours: {
        median: median(mergeHours),
        average: mergeHours.length ? mergeHours.reduce((a, b) => a + b, 0) / mergeHours.length : null,
        max: mergeHours.length ? Math.max(...mergeHours) : null,
      },
      prs: merged.map((pr) => ({
        number: pr.number,
        title: pr.title,
        hours: (new Date(pr.merged_at).getTime() - new Date(pr.created_at).getTime()) / 3600000,
      })),
    },
    rebases: { prs: rebased, events: rebaseEvents },
    open: {
      count: openPrs.length,
      stale: stale.map((pr) => pr.number),
    },
    trees,
    branches: { local: localBranches, remote: remoteBranches },
  }

  if (AS_JSON) {
    console.log(JSON.stringify(data, null, 2))
    return
  }

  const fmt = (value) => value === null || value === undefined ? '—' : (Math.round(value * 10) / 10).toString()
  const lines = [
    `Метрики параллельной работы (окно ${DAYS} дн, снято ${data.takenAt.slice(0, 16).replace('T', ' ')} UTC):`,
    '',
    '| Что | Значение |',
    '|---|---|',
    `| Слито PR | ${data.merged.count} |`,
    `| Время PR → мерж: медиана / среднее / максимум | ${fmt(data.merged.hours.median)} / ${fmt(data.merged.hours.average)} / ${fmt(data.merged.hours.max)} ч |`,
    `| PR, переписанных заново (rebase/force-push) | ${data.rebases.prs} (событий ${data.rebases.events}) |`,
    `| Открытых PR / без движения > ${STALE_PR_HOURS} ч | ${data.open.count} / ${data.open.stale.length} |`,
    `| Рабочих деревьев | ${data.trees} |`,
    `| Локальных / удалённых веток | ${data.branches.local} / ${data.branches.remote} |`,
  ]
  if (data.open.stale.length) lines.push('', `Без движения: ${data.open.stale.map((n) => '#' + n).join(', ')}`)
  console.log(lines.join('\n'))
}

main().catch((e) => {
  console.error('метрики упали:', e && e.message ? e.message : e)
  process.exit(1)
})
