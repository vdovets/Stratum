import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseScheduled, scheduledSnapshot, reglamentReport } from './reglament-report.mjs'

test('parseScheduled/scheduledSnapshot: до/после token-report --scheduled --json', () => {
  const raw = JSON.stringify({ windowDays: 7, scheduled: { sessions: 11, tokens: 224900000, sharePct: 3.3 }, others: { sessions: 131, tokens: 6548900000 } })
  assert.equal(parseScheduled(raw).scheduled.sharePct, 3.3)
  const snap = scheduledSnapshot({ now: Date.parse('2026-12-21T16:00:00Z'), days: 7, run: () => raw })
  assert.equal(snap.schema, 'reglament-savings/1')
  assert.equal(snap.scheduled.before.sharePct, 5.8)
  assert.equal(snap.scheduled.before.sessions, 13)
  assert.equal(snap.scheduled.after.sharePct, 3.3)
  assert.equal(snap.scheduled.after.sessions, 11)
  assert.match(snap.scheduled.after.source, /token-report.*--scheduled/)
  assert.match(snap.scheduled.note, /оценка/)
})

test('reglamentReport: прогоны, оценка, логи, источник и период', () => {
  const root = mkdtempSync(join(tmpdir(), 'reglament-report-'))
  mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
  mkdirSync(join(root, 'inbox', 'reglament', 'logs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'tasks', 'savings-baseline.json'), JSON.stringify({ takenAt: '2026-12-16', windowDays: 14, newSessionPrompt: 8550, totals: { requests: 10, avgPrompt: 1000, input: 100, cacheRead: 900, output: 200 } }))
  writeFileSync(join(root, 'inbox', 'reglament', 'runs.jsonl'), JSON.stringify({ ts: new Date().toISOString(), task: 'pr-behind', code: 0 }) + '\n')
  writeFileSync(join(root, 'inbox', 'reglament', 'logs', 'pr-behind.log'), 'ok\n')
  const raw = JSON.stringify({ windowDays: 7, scheduled: { sessions: 11, tokens: 1, sharePct: 3.3 }, others: { sessions: 1, tokens: 2 } })
  const r = reglamentReport(root, { days: 7, run: () => raw })
  assert.equal(r.runs.ok, 1)
  assert.equal(r.estimate.wakeTokens, 8550)
  assert.equal(r.logs.mirror.length, 1)
  assert.ok(Array.isArray(r.sources) && r.sources.length >= 3)
  assert.match(r.note, /оценка/)
  assert.equal(r.scheduled.after.sharePct, 3.3)
})
