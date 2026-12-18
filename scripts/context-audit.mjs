#!/usr/bin/env node
/** Build var/context-audit.json from token-report + context-budget + finance snapshot. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { buildAudit, SCHEMA } from '../infra/spiral-home/audit.mjs'

const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback }
const days = Number(opt('days', 7))
const root = opt('root', process.cwd())
const out = opt('out', join(root, 'var', 'context-audit.json'))
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } }

function runJson(script, extra = []) {
  const r = spawnSync(process.execPath, [join(root, 'scripts', script), ...extra], { encoding: 'utf8', timeout: 180000, cwd: root })
  if (r.status !== 0) throw new Error(`${script} exit ${r.status}: ${(r.stderr || r.stdout || '').slice(0, 200)}`)
  return JSON.parse(r.stdout)
}

const report = runJson('token-report.mjs', ['--json', '--days', String(days)])
const budget = runJson('context-budget.mjs', ['--json'])
const finance = readJson(join(root, 'var', 'finance', 'snapshot.json'))
const result = buildAudit({ report, budget, finance, windowDays: days })
if (!result.ok) { console.error(result.empty); process.exit(2) }
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
console.log(`context-audit: ${out} · сессий ${result.totals.sessions}, всего ${result.totals.total}, кэш ${(result.cacheHitRate === null ? '—' : (result.cacheHitRate * 100).toFixed(1) + '%')} · ${result.schema}`)
