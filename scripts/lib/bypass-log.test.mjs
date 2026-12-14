import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendBypass, readLog, summaryLine, bypassSummary } from './bypass-log.mjs'

test('журнал обходов: пишет, дедуплицирует, считает по типам', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bypass-'))
  const file = join(dir, 'state', 'bypass.json')
  const now = new Date('2026-12-14T10:00:00Z')
  assert.equal(appendBypass(file, { type: 'guards', reason: 'срочно' }, now).ok, false, 'причина <8 не пишется')
  assert.equal(appendBypass(file, { type: 'неизвестно', reason: 'достаточно длинная' }, now).ok, false)
  assert.equal(appendBypass(file, { type: 'guards', reason: 'продолжение сессии', branch: 'fix/x' }, now).ok, true)
  assert.equal(appendBypass(file, { type: 'guards', reason: 'продолжение сессии', branch: 'fix/x' }, now).ok, false, 'дубль за 12 часов')
  appendBypass(file, { type: 'preflight', reason: 'снимок релизов отстал', branch: 'fix/x' }, now)
  appendBypass(file, { type: 'portal', reason: 'страница в другом PR', branch: 'fix/x' }, now)

  const items = readLog(file).items
  assert.equal(items.length, 3)
  const summary = bypassSummary(items, { days: 7, now })
  assert.equal(summary.total, 3)
  assert.equal(summary.byType.guards, 1)
  assert.match(summaryLine(items, { days: 7, now }), /обходов гейтов за 7 дней: 3 \(guards 1/)
  assert.match(summaryLine([], { days: 7, now }), /нет/)
  assert.match(summaryLine(items, { days: 7, now: new Date('2027-01-20T00:00:00Z') }), /нет/, 'окно истекло')

  rmSync(dir, { recursive: true, force: true })
})

test('битый журнал читается как пустой, а не падает', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bypass-bad-'))
  const file = join(dir, 'bypass.json')
  appendBypass(file, { type: 'guards', reason: 'нормальная причина' })
  writeFileSync(file, '{не json')
  assert.deepEqual(readLog(file), { items: [] })
  rmSync(dir, { recursive: true, force: true })
})
