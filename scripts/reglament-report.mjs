#!/usr/bin/env node
/**
 * @file scripts/reglament-report.mjs
 * @role Снимок «Сэкономлено» для Spiral UI: прогоны из inbox/reglament/runs.jsonl,
 *       оценка по docs/tasks/savings-baseline.json, логи /var/log/reglament-*.log
 *       и до/после `token-report --scheduled --json`. Источник, период и «оценка»
 *       сохраняются в var/reglament-savings.json. Без сети и модели; секреты не читаются.
 * @usage node scripts/reglament-report.mjs [--json] [--write] [--days 7]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeSavings } from '../infra/spiral-home/reglament.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BEFORE = { sessions: 13, sharePct: 5.8, source: 'docs/decisions/0019-token-economy.md', at: '2026-12-12', note: 'снимок 12.12: 13 сессий регламента против 82 остальных' }

export function parseScheduled(text) {
  const data = JSON.parse(text)
  if (!data || !data.scheduled) throw new Error('token-report --scheduled --json: нет поля scheduled')
  return data
}

export function scheduledSnapshot({ now = Date.now(), days = 7, run } = {}) {
  const exec = run || (() => {
    const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'token-report.mjs'), '--days', String(days), '--scheduled', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (res.status !== 0) throw new Error('token-report --scheduled: ' + String(res.stderr || res.stdout || 'код ' + res.status).slice(0, 240))
    return res.stdout
  })
  const data = parseScheduled(exec())
  return {
    schema: 'reglament-savings/1',
    generatedAt: new Date(now).toISOString(),
    windowDays: days,
    scheduled: {
      before: BEFORE,
      after: {
        sessions: data.scheduled.sessions ?? null,
        tokens: data.scheduled.tokens ?? null,
        sharePct: data.scheduled.sharePct ?? null,
        others: data.others || null,
        source: 'scripts/token-report.mjs --scheduled --json',
        windowDays: data.windowDays ?? days,
        generatedAt: data.generatedAt || new Date(now).toISOString(),
      },
      note: 'оценка: доля регламента смешана с другими изменениями; смотреть вместе с прогонами без модели',
    },
  }
}

export function reglamentReport(root = ROOT, { now = Date.now(), days = 7, run } = {}) {
  const savings = computeSavings(root, { now, days })
  const snap = scheduledSnapshot({ now, days, run })
  return { ...savings, scheduled: snap.scheduled, snapshot: { schema: snap.schema, generatedAt: snap.generatedAt } }
}

function parseArgs(argv) {
  const out = { json: false, write: false, days: 7, help: false, error: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--write') out.write = true
    else if (a === '--days') { out.days = Number(argv[++i]) || 7 }
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/reglament-report.mjs [--json] [--write] [--days 7]')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  const report = reglamentReport(ROOT, { days: opts.days })
  if (opts.write) {
    const file = join(ROOT, 'var', 'reglament-savings.json')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ schema: report.snapshot.schema, generatedAt: report.snapshot.generatedAt, windowDays: report.days, scheduled: report.scheduled }, null, 2) + '\n')
  }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`Сэкономлено за ${report.days} дн. (с ${String(report.windowSince).slice(0, 10)}) — оценка`)
    console.log(`Прогонов без модели: ${report.runs.total} (успешно ${report.runs.ok}, сбоев ${report.runs.failed}); пробуждение: ~${report.estimate.wakeTokens} ток. ≈ $${report.estimate.wakeUsd.toFixed(2)}; полная оценка: ~${report.estimate.tokens} ток. ≈ $${report.estimate.usd.toFixed(2)}`)
    console.log(`Логи: /var/log/reglament-*.log — ${report.logs.host.length}, зеркало — ${report.logs.mirror.length}; источник: ${report.sources.join(', ')}`)
    console.log(`token-report --scheduled: до ${report.scheduled.before.sessions} сессий / ${report.scheduled.before.sharePct}% (${report.scheduled.before.at}); после ${report.scheduled.after ? `${report.scheduled.after.sessions} сессий / ${report.scheduled.after.sharePct}%` : 'нет снимка'}`)
    console.log(report.note)
  }
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
