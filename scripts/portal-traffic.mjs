#!/usr/bin/env node
/**
 * @file scripts/portal-traffic.mjs
 * @role Настоящий трафик портала из журнала доступа nginx: визиты и просмотры по дням.
 * @usage node scripts/portal-traffic.mjs [--days 7] [--json] [--file <лог>]
 * @invariants Только читает лог (файл или `docker logs portal` по ssh); ничего не пишет.
 * @exports parseLine, summarize
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// ops/ в git не лежит: ключи живут в основном дереве, а скрипт может работать из .worktrees.
const MAIN = (() => {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', cwd: ROOT }).trim()
    return join(common, '..')
  } catch { return ROOT }
})()
const HOST = 'agent@82.23.177.216'
const KEY = join(MAIN, 'ops', 'ssh', 'id_ed25519_stratum')
const KNOWN = join(MAIN, 'ops', 'ssh', 'known_hosts')
const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' }

/** Строка combined-лога nginx → {date, ip, path, status} либо null. */
export function parseLine(line) {
  const m = /^(\S+) - - \[(\d{2})\/(\w{3})\/(\d{4}):[^\]]+\] "(\S+) (\S+)[^"]*" (\d{3}) \d+ "[^"]*" "[^"]*"(?: "([^"]*)")?$/.exec(line)
  if (!m) return null
  const [, remote, day, mon, year, , path, status, xff] = m
  if (!MONTHS[mon]) return null
  const chain = (xff || '').split(',').map((part) => part.trim()).filter((part) => part && part !== '-')
  const ip = chain.length ? chain[chain.length - 1] : remote
  // Берём последний адрес цепочки: его дописывает прокси; левые клиент может подделать.
  return { date: year + '-' + MONTHS[mon] + '-' + day, ip, path, status: Number(status) }
}


export function summarize(lines, { days = 7, today = '' } = {}) {
  const perDay = new Map()
  for (const line of lines) {
    const row = parseLine(line)
    if (!row) continue
    const day = perDay.get(row.date) || { date: row.date, visits: new Set(), views: 0 }
    day.visits.add(row.ip)
    const page = row.path.split('?')[0]
    const isPage = page === '/' || /\.html$/.test(page)
    if (isPage && row.status >= 200 && row.status < 300) day.views += 1
    perDay.set(row.date, day)
  }
  const all = [...perDay.values()].sort((a, b) => a.date.localeCompare(b.date))
  const cut = today ? all.filter((d) => d.date <= today) : all
  const picked = cut.slice(-days)
  return picked.map((d) => ({ date: d.date, visits: d.visits.size, views: d.views }))
}

export function readLog(days) {
  const fileIdx = process.argv.indexOf('--file')
  const file = fileIdx >= 0 ? process.argv[fileIdx + 1] : ''
  if (file) return readFileSync(file, 'utf8').split('\n')
  const out = execFileSync('ssh', ['-p', '2222', '-i', KEY, '-o', `UserKnownHostsFile=${KNOWN}`,
    '-o', 'BatchMode=yes', HOST, `sudo -n docker logs --since ${days * 24 + 24}h portal 2>&1`],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return out.split('\n')
}

function main() {
  const daysIdx = process.argv.indexOf('--days')
  const days = daysIdx >= 0 ? Number(process.argv[daysIdx + 1]) || 7 : 7
  const asJson = process.argv.includes('--json')
  let rows
  try {
    rows = summarize(readLog(days), { days })
  } catch (error) {
    console.error('нет данных: журнал портала недоступен (' + String(error.message).split('\n')[0] + ')')
    return 1
  }
  if (!rows.length) {
    console.error('нет данных: в журнале нет записей за ' + days + ' дн.')
    return 1
  }
  if (asJson) console.log(JSON.stringify({ days: rows }, null, 2))
  else {
    console.log('дата\tвизиты\tпросмотры')
    for (const row of rows) console.log(`${row.date}\t${row.visits}\t${row.views}`)
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
