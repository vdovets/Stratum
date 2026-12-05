#!/usr/bin/env node
/**
 * Daily / monthly digest of the control audit trail.
 *
 * Reads docs/audit/*.jsonl (written by @stratum/control), prints:
 * - counts by event kind and by day;
 * - which tools asked for approval and how often;
 * - subagent peaks and budget notes;
 * - jobs that ran in the background.
 *
 * Read-only: nothing is written, nothing is sent.
 *
 * Usage:
 *   node scripts/control-audit-report.mjs            # all months, last 14 days
 *   node scripts/control-audit-report.mjs --days 7
 *   node scripts/control-audit-report.mjs --dir docs/audit
 */
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}

const dir = path.resolve(argOf('--dir', 'docs/audit'))
const days = Number(argOf('--days', '14'))
const since = Date.now() - days * 24 * 60 * 60 * 1000

if (!fs.existsSync(dir)) {
  console.error(`нет каталога ${dir}`)
  process.exit(1)
}

/** @type {Array<Record<string, unknown>>} */
const events = []
for (const name of fs.readdirSync(dir)) {
  if (!name.endsWith('.jsonl')) continue
  const text = fs.readFileSync(path.join(dir, name), 'utf8')
  for (const line of text.split('\n')) {
    if (line.trim().length === 0) continue
    try {
      const event = JSON.parse(line)
      if (typeof event.ts === 'string' && Date.parse(event.ts) >= since) events.push(event)
    } catch {
      // skip malformed lines
    }
  }
}

if (events.length === 0) {
  console.log(`событий за ${days} дн. нет`)
  process.exit(0)
}

const by = (key) => {
  const map = new Map()
  for (const event of events) {
    const value = String(event[key] ?? '—')
    map.set(value, (map.get(value) ?? 0) + 1)
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1])
}

console.log(`Аудит: ${events.length} событий за ${days} дн. (${dir})\n`)

console.log('По типам:')
for (const [kind, count] of by('kind')) console.log(`  ${kind.padEnd(18)} ${count}`)

console.log('\nПо дням:')
const byDay = new Map()
for (const event of events) {
  const day = String(event.ts).slice(0, 10)
  byDay.set(day, (byDay.get(day) ?? 0) + 1)
}
for (const [day, count] of [...byDay.entries()].sort()) console.log(`  ${day}  ${count}`)

const asked = events.filter((event) => event.kind === 'approval-asked')
if (asked.length > 0) {
  console.log('\nЧто спрашивало подтверждение:')
  const tools = new Map()
  for (const event of asked) tools.set(String(event.tool ?? '—'), (tools.get(String(event.tool ?? '—')) ?? 0) + 1)
  for (const [tool, count] of [...tools.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${tool.padEnd(24)} ${count}`)
}

const starts = events.filter((event) => event.kind === 'subagent-start')
if (starts.length > 0) {
  const peaks = new Map()
  for (const event of starts) {
    const live = Number(event.live ?? 0)
    const session = String(event.session ?? '—')
    peaks.set(session, Math.max(peaks.get(session) ?? 0, live))
  }
  console.log('\nПик живых субагентов по сессиям:')
  for (const [session, peak] of [...peaks.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${session}  ${peak}`)
}

const budget = events.filter((event) => event.kind === 'budget-note')
if (budget.length > 0) {
  console.log(`\nПревышений бюджета: ${budget.length}`)
  for (const event of budget.slice(-5)) console.log(`  ${event.ts}  ${event.session}  live=${event.live} max=${event.maxLive}`)
}

const jobs = events.filter((event) => event.kind === 'job/registered')
if (jobs.length > 0) {
  console.log('\nФоновые задания:')
  for (const event of jobs.slice(-10)) console.log(`  ${event.ts}  ${event.jobKind ?? '—'}  ${String(event.label ?? '').slice(0, 60)}`)
}
