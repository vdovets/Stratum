/**
 * @file scripts/analytics-uptime.test.mjs
 * @role Живость в снимке аналитики: кэш ищется и в рабочем дереве, и в основном.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectUptime } from './analytics.mjs'

test('collectUptime: кэша нет — пусто; есть только в MAIN — читает MAIN', () => {
  const base = mkdtempSync(join(tmpdir(), 'analytics-uptime-'))
  const root = join(base, 'worktree')
  const main = join(base, 'main')
  mkdirSync(root, { recursive: true })
  mkdirSync(join(main, '.cache'), { recursive: true })
  assert.deepEqual(collectUptime({ root, main }), { ok: 0, fail: 0, unknown: 0, items: [] })
  writeFileSync(join(main, '.cache', 'host-status.json'), JSON.stringify({
    a: { status: 'ok', lastRun: '2026-12-24T08:00:00Z' },
    b: { status: 'fail', lastRun: '2026-12-24T08:00:00Z' },
    c: {},
  }))
  const res = collectUptime({ root, main })
  assert.equal(res.ok, 1)
  assert.equal(res.fail, 1)
  assert.equal(res.unknown, 1)
  assert.equal(res.items.length, 3)
})

test('collectUptime: кэш в рабочем дереве важнее MAIN', () => {
  const base = mkdtempSync(join(tmpdir(), 'analytics-uptime-'))
  const root = join(base, 'worktree')
  const main = join(base, 'main')
  mkdirSync(join(root, '.cache'), { recursive: true })
  mkdirSync(join(main, '.cache'), { recursive: true })
  writeFileSync(join(root, '.cache', 'host-status.json'), JSON.stringify({ a: { status: 'ok' } }))
  writeFileSync(join(main, '.cache', 'host-status.json'), JSON.stringify({ b: { status: 'fail' } }))
  const res = collectUptime({ root, main })
  assert.equal(res.ok, 1)
  assert.equal(res.fail, 0)
})
