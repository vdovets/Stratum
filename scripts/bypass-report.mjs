#!/usr/bin/env node
/**
 * @file scripts/bypass-report.mjs
 * @role Печать счёта обходов гейтов из `var/state/bypass.json` — одна строка для
 *       `preflight.sh` и разбор по типам по запросу (S-2026-12-0096: обходы были
 *       видны только в телах PR на GitHub, а git о них не знал).
 * @usage node scripts/bypass-report.mjs [--line] [--days 7] [--json]
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { readLog, bypassSummary, summaryLine, defaultLogFile } from './lib/bypass-log.mjs'

const argv = process.argv.slice(2)
const has = (name) => argv.includes(name)
const opt = (name, def = '') => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}

const logFile = opt('--file', '') ? resolve(process.cwd(), opt('--file', '')) : defaultLogFile()
const days = Number(opt('--days', '7')) || 7
const items = existsSync(logFile) ? readLog(logFile).items : []

if (has('--json')) {
  console.log(JSON.stringify({ file: logFile, ...bypassSummary(items, { days }) }, null, 2))
} else if (has('--list')) {
  for (const item of items) {
    console.log(`${item.at} · ${item.type} · ${item.branch || '—'} · ${item.reason}`)
  }
  if (!items.length) console.log('обходов не записано')
} else {
  console.log(summaryLine(items, { days }))
}
