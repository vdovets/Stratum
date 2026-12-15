#!/usr/bin/env node
/**
 * Build the finance-snapshot/1 from DSH logs and write var/finance/snapshot.json.
 * Run on the host; no secrets are printed or written.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { buildSnapshot, summarize } from './core.mjs'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const root = resolve(flag('--root', process.cwd()))
const days = Number(flag('--days', '30'))
const sessionsDir = flag('--sessions', join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions'))
const out = resolve(flag('--out', join(root, 'var', 'finance', 'snapshot.json')))
if (args.includes('--help')) {
  console.log('usage: node infra/spiral-finance/cli.mjs [--root DIR] [--sessions DIR] [--days N] [--out FILE] [--dry-run]')
  process.exit(0)
}
const snapshot = buildSnapshot({
  sessionsDir,
  tasksFile: join(root, 'docs', 'tasks', 'registry.json'),
  pricesFile: join(root, 'docs', 'finance-prices.json'),
  topupsFile: join(root, 'var', 'finance', 'topups.json'),
  now: Date.now(),
  days: Number.isFinite(days) && days > 0 ? days : 30,
})
const dir = dirname(out)
if (!args.includes('--dry-run')) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(out, JSON.stringify(snapshot, null, 2) + '\n')
}
console.log(summarize(snapshot))
console.log(`snapshot: ${out} (${snapshot.totals.sessions} сессий, ${snapshot.totals.tokens.total} токенов)`)
