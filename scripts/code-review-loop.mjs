#!/usr/bin/env node
/** Run our module tests and update docs/portal/code-review.json (no network). */
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const FILE = 'docs/portal/code-review.json'
const REVIEW = new Set(['pass', 'findings', 'fail', 'pending'])
const POLYGON = new Set(['pass', 'fail', 'pending'])
const REQUIRED = 2
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const data = JSON.parse(readFileSync(FILE, 'utf8'))
let changed = false

function runOne(m) {
  const start = Date.now()
  const r = spawnSync('bash', ['-lc', m.test], { encoding: 'utf8', timeout: 120000 })
  const out = `${r.stdout || ''}\n${r.stderr || ''}`
  const pass = (out.match(/^ℹ pass (\d+)/m) || [])[1]
  const fail = (out.match(/^ℹ fail (\d+)/m) || [])[1]
  const total = (out.match(/^ℹ tests (\d+)/m) || [])[1]
  const ran = total !== undefined ? Number(total) : Number(pass || 0) + Number(fail || 0)
  const ok = r.status === 0 && ran > 0 && Number(fail || 0) === 0
  if (ok) { m.testsStreak = (m.tests === 'pass' ? (m.testsStreak || 0) : 0) + 1; m.tests = 'pass' } else { m.testsStreak = 0; m.tests = 'fail' }
  m.testsAt = new Date().toISOString()
  m.testsSummary = `${pass !== undefined ? `pass ${pass}${fail !== undefined ? `, fail ${fail}` : ''}` : `exit ${r.status}`}${ran === 0 ? ' — 0 tests' : ''}`
  return { id: m.id, status: m.tests, streak: m.testsStreak, summary: m.testsSummary, ms: Date.now() - start }
}

if (flag('--polygon')) {
  const id = args[args.indexOf('--polygon') + 1]
  const status = value('--status') || 'pass'
  if (!POLYGON.has(status)) throw new Error('polygon status must be pass|fail|pending')
  const m = data.modules.find((x) => x.id === id)
  if (!m) throw new Error('unknown module: ' + id)
  if (status === 'pass') m.polygonStreak = (m.polygon === 'pass' ? (m.polygonStreak || 0) : 0) + 1; else m.polygonStreak = 0
  m.polygon = status
  m.polygonAt = new Date().toISOString()
  m.polygonNote = value('--note') || m.polygonNote || ''
  changed = true
} else if (flag('--review')) {
  const id = args[args.indexOf('--review') + 1]
  const status = value('--status') || 'pass'
  if (!REVIEW.has(status)) throw new Error('review status must be pass|findings|fail|pending')
  const m = data.modules.find((x) => x.id === id)
  if (!m) throw new Error('unknown module: ' + id)
  if (status === 'pass') m.reviewStreak = (m.review === 'pass' ? (m.reviewStreak || 0) : 0) + 1; else m.reviewStreak = 0
  m.review = status
  m.reviewNote = value('--note') || m.reviewNote || ''
  changed = true
} else if (flag('--check')) {
  if (!Array.isArray(data.modules) || data.modules.length === 0) throw new Error('empty registry')
  for (const m of data.modules) if (!m.id || !m.path || !m.test || !POLYGON.has(m.polygon || 'pending')) throw new Error('bad module row: ' + JSON.stringify(m))
} else if (flag('--run') || flag('--all')) {
  const only = args.filter((a) => !a.startsWith('-') && !['pass', 'findings', 'fail', 'pending'].includes(a))
  const ids = flag('--all') ? data.modules.map((m) => m.id) : (only.length ? only : [])
  if (!ids.length) throw new Error('use --run <id...> or --all')
  for (const id of ids) { const m = data.modules.find((x) => x.id === id); if (!m) throw new Error('unknown module: ' + id); const r = runOne(m); changed = true; console.log(`${r.status === 'pass' && r.streak >= REQUIRED ? '✅' : r.status === 'pass' ? '◐' : '❌'} ${r.id}: ${r.summary} (${r.side}) (${r.ms} ms)`.replace(' (undefined)', '')) }
} else { console.log('usage: --run <id...>|--all | --review <id> --status pass|findings|fail|pending | --polygon <id> --status pass|fail|pending [--note text] | --check'); process.exit(0) }

if (changed) { data.updated = new Date().toISOString(); writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n') }
if (flag('--check')) console.log(`реестр кода: ${data.modules.length} модулей, чисто`)
