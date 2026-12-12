#!/usr/bin/env node
/**
 * @file scripts/analytics.mjs
 * @role Собирает данные для страниц аналитики портала из настоящих источников.
 * @usage node scripts/analytics.mjs [--out docs/portal/analytics.json]
 * @invariants Пишет только JSON со снимком и датой съёма; ничего не меняет в источниках.
 * @exports collect
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN = (() => {
  try { return join(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', cwd: ROOT }).trim(), '..') } catch { return ROOT }
})()
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
const read = (path) => readFileSync(join(ROOT, path), 'utf8')

function token() {
  const file = join(MAIN, 'secrets', 'gh-token')
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : ''
}
function api(path) {
  const out = execFileSync('curl', ['-fsSL', '-H', 'Authorization: token ' + token(), 'https://api.github.com' + path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return JSON.parse(out)
}

/** Спираль: находки по неделям с нарезкой по классу и числом повторов. */
export function collectSpiral() {
  const dir = join(ROOT, 'docs', 'spiral', 'incidents')
  if (!existsSync(dir)) return { weeks: [], classes: [], repeats: 0 }
  const cards = []
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
      if (!line.trim()) continue
      try { cards.push(JSON.parse(line)) } catch { /* битая строка не считается */ }
    }
  }
  const week = (iso) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    const day = (d.getUTCDay() + 6) % 7
    d.setUTCDate(d.getUTCDate() - day)
    return d.toISOString().slice(0, 10)
  }
  const weeks = new Map()
  for (const card of cards) {
    const w = week(card.at)
    if (!w) continue
    const bucket = weeks.get(w) || { week: w, total: 0 }
    bucket.total += 1
    const cls = card.class || 'другое'
    bucket[cls] = (bucket[cls] || 0) + 1
    weeks.set(w, bucket)
  }
  const classes = [...new Set(cards.map((c) => c.class).filter(Boolean))].sort()
  return {
    weeks: [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)),
    classes,
    total: cards.length,
    repeats: cards.filter((c) => c.repeat_of).length,
    severities: cards.reduce((acc, c) => { acc[c.severity || '—'] = (acc[c.severity || '—'] || 0) + 1; return acc }, {}),
  }
}

/** Долги: сколько открыто по приоритету, сколько закрыто. */
export function collectDebts() {
  const text = existsSync(join(ROOT, 'docs', 'backlog.md')) ? read('docs/backlog.md') : ''
  const open = { P1: 0, P2: 0, P3: 0 }
  const done = { P1: 0, P2: 0, P3: 0 }
  for (const line of text.split('\n')) {
    // Пункт долга: список, необязательный чекбокс, необязательные звёздочки, приоритет.
    const m = /^\s*- (?:(\[[ x]\]) )?\*{0,2}(P[123])\b/.exec(line)
    if (!m) continue
    const closed = m[1] === '[x]'
    ;(closed ? done : open)[m[2]] += 1
  }
  return { open, done, total: open.P1 + open.P2 + open.P3 + done.P1 + done.P2 + done.P3 }
}

/** Трафик портала: визиты и просмотры по дням и топ страниц. */
export function collectTraffic({ days = 7 } = {}) {
  try {
    const out = execFileSync('ssh', ['-p', '2222', '-i', join(MAIN, 'ops', 'ssh', 'id_ed25519_stratum'),
      '-o', 'UserKnownHostsFile=' + join(MAIN, 'ops', 'ssh', 'known_hosts'), '-o', 'BatchMode=yes',
      'agent@82.23.177.216', `sudo -n docker logs --since ${days * 24 + 24}h portal 2>&1`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    const rows = []
    const pages = new Map()
    for (const line of out.split('\n')) {
      const m = /^(\S+) - - \[(\d{2})\/(\w{3})\/(\d{4}):[^\]]+\] "GET (\S+)[^"]*" (\d{3}) /.exec(line)
      if (!m) continue
      const [, ip, , , , rawPath, status] = m
      const path = rawPath.split('?')[0]
      rows.push({ date: m[2] + '/' + m[3], ip, path, status: Number(status) })
      if (Number(status) < 300 && (path === '/' || /\.html$/.test(path))) pages.set(path, (pages.get(path) || 0) + 1)
    }
    const perDay = new Map()
    for (const row of rows) {
      const bucket = perDay.get(row.date) || { date: row.date, visits: new Set(), views: 0 }
      bucket.visits.add(row.ip)
      if (row.status < 300 && (row.path === '/' || /\.html$/.test(row.path))) bucket.views += 1
      perDay.set(row.date, bucket)
    }
    const top = [...pages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([path, views]) => ({ path, views }))
    return { days: [...perDay.values()].map((d) => ({ date: d.date, visits: d.visits.size, views: d.views })), top }
  } catch (error) {
    return { days: [], top: [], error: String(error.message).split('\n')[0] }
  }
}

/** Живость: таймеры и их статусы из host-status.json. */
export function collectUptime() {
  const file = join(ROOT, 'docs', 'tasks', 'host-status.json')
  if (!existsSync(file)) return { ok: 0, fail: 0, unknown: 0, items: [] }
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const items = Object.entries(data).map(([name, value]) => ({ name, status: value.status || 'unknown', lastRun: value.lastRun || null }))
  return {
    ok: items.filter((i) => i.status === 'ok').length,
    fail: items.filter((i) => i.status === 'fail').length,
    unknown: items.filter((i) => !['ok', 'fail'].includes(i.status)).length,
    items,
  }
}

/** Код: строки по каталогам по месяцам (git log --numstat). */
export function collectCode({ months = 4 } = {}) {
  const out = git(['log', '--numstat', '--pretty=format:%ad', '--date=format:%Y-%m', '--since=' + months + '.months'])
  const byMonth = new Map()
  let current = null
  for (const line of out.split('\n')) {
    if (/^\d{4}-\d{2}$/.test(line.trim())) { current = line.trim(); continue }
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line)
    if (!m || !current) continue
    const added = m[1] === '-' ? 0 : Number(m[1])
    const removed = m[2] === '-' ? 0 : Number(m[2])
    const top = m[3].includes('/') ? m[3].split('/')[0] : '(корень)'
    const bucket = byMonth.get(current) || { month: current, dirs: {} }
    bucket.dirs[top] = (bucket.dirs[top] || 0) + added + removed
    byMonth.set(current, bucket)
  }
  return { months: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)) }
}

/** Кросс-тест: сколько объектов в каком состоянии по матрице. */
export function collectRecon() {
  const file = join(ROOT, 'docs', 'recon', 'matrix.md')
  if (!existsSync(file)) return { ok: 0, mismatch: 0, missing: 0, unknown: 0, total: 0 }
  const counts = { '✅': 0, '⚠️': 0, '❌': 0, '❓': 0 }
  for (const line of read('docs/recon/matrix.md').split('\n')) {
    if (!line.startsWith('|') || !/^[A-Z]{2}-\d+/.test(line.replace(/^\|\s*/, ''))) continue
    for (const mark of Object.keys(counts)) {
      const hits = line.split(mark).length - 1
      counts[mark] += hits
    }
  }
  return { ok: counts['✅'], mismatch: counts['⚠️'], missing: counts['❌'], unknown: counts['❓'], total: Object.values(counts).reduce((a, b) => a + b, 0) }
}

/** PR: открыто/влито по дням и медиана времени до мержа (GitHub API). */
export function collectPullRequests() {
  if (!token()) return { days: [], medianHours: null, error: 'нет токена' }
  try {
    const pulls = api('/repos/vdovets/Stratum/pulls?state=all&per_page=100&sort=created&direction=desc')
    const days = new Map()
    const mergeHours = []
    for (const pr of pulls) {
      const created = pr.created_at ? pr.created_at.slice(0, 10) : null
      if (!created) continue
      const bucket = days.get(created) || { date: created, opened: 0, merged: 0 }
      bucket.opened += 1
      if (pr.merged_at) {
        bucket.merged += 1
        mergeHours.push((new Date(pr.merged_at) - new Date(pr.created_at)) / 36e5)
      }
      days.set(created, bucket)
    }
    mergeHours.sort((a, b) => a - b)
    const median = mergeHours.length ? mergeHours[Math.floor(mergeHours.length / 2)] : null
    return {
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
      medianHours: median === null ? null : Math.round(median * 10) / 10,
      sample: pulls.length,
    }
  } catch (error) {
    return { days: [], medianHours: null, error: String(error.message).split('\n')[0] }
  }
}

/** Проверки CI: доля неуспешных прогонов по workflow. */
export function collectCi() {
  if (!token()) return { workflows: [], error: 'нет токена' }
  try {
    const runs = api('/repos/vdovets/Stratum/actions/runs?per_page=100').workflow_runs || []
    const byWorkflow = new Map()
    for (const run of runs) {
      if (!run.conclusion) continue
      const bucket = byWorkflow.get(run.name) || { name: run.name, total: 0, failed: 0 }
      bucket.total += 1
      if (run.conclusion !== 'success') bucket.failed += 1
      byWorkflow.set(run.name, bucket)
    }
    return { workflows: [...byWorkflow.values()].map((w) => ({ ...w, rate: Math.round((w.failed / w.total) * 100) })).sort((a, b) => b.rate - a.rate), sample: runs.length }
  } catch (error) {
    return { workflows: [], error: String(error.message).split('\n')[0] }
  }
}

export function collect() {
  return {
    generatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    spiral: collectSpiral(),
    debts: collectDebts(),
    traffic: collectTraffic(),
    uptime: collectUptime(),
    code: collectCode(),
    recon: collectRecon(),
    prs: collectPullRequests(),
    ci: collectCi(),
  }
}

function main() {
  const idx = process.argv.indexOf('--out')
  const out = idx >= 0 ? process.argv[idx + 1] : join(ROOT, 'docs', 'portal', 'analytics.json')
  const data = collect()
  writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
  console.log('снимок: ' + out)
  for (const key of ['spiral', 'debts', 'traffic', 'uptime', 'code', 'recon', 'prs', 'ci']) {
    const part = data[key]
    const bad = part && part.error ? ' (ошибка: ' + part.error + ')' : ''
    console.log('  ' + key + ': ' + (Array.isArray(part) ? part.length : Object.keys(part || {}).join(',')) + bad)
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
