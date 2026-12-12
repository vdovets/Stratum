import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isFresh, maxHoursFrom } from './analytics-fresh.mjs'

const SELF = new URL('./analytics-fresh.mjs', import.meta.url).pathname

const now = new Date('2026-12-12T12:00:00Z')

test('isFresh: снимок часовой давности свежий', () => {
  assert.equal(isFresh({ generatedAt: '2026-12-12T11:00:00Z' }, { now }).fresh, true)
})

test('isFresh: старый снимок — отказ с причиной', () => {
  const result = isFresh({ generatedAt: '2026-12-09T11:00:00Z' }, { now })
  assert.equal(result.fresh, false)
  assert.match(result.reason, /старше/)
})

test('isFresh: нет даты — отказ', () => {
  assert.equal(isFresh({}, { now }).fresh, false)
})

test('isFresh: дата из будущего — отказ, а не «свежий снимок»', () => {
  const result = isFresh({ generatedAt: '2099-01-01T00:00:00Z' }, { now })
  assert.equal(result.fresh, false)
  assert.match(result.reason, /будущем/)
})

test('isFresh: несколько минут вперёд — расхождение часов, не отказ', () => {
  assert.equal(isFresh({ generatedAt: '2026-12-12T12:02:00Z' }, { now }).fresh, true)
})

test('maxHoursFrom: мусор и ноль — ошибка, а не тихие 48', () => {
  for (const bad of ['abc', '0', '-5', '', '48ч']) {
    assert.match(maxHoursFrom(['--max-hours', bad]).error || '', /положительное число/, 'порог: ' + JSON.stringify(bad))
  }
  assert.match(maxHoursFrom(['--max-hours']).error, /положительное число/)
  assert.equal(maxHoursFrom([]).hours, 48)
  assert.equal(maxHoursFrom(['--max-hours', '12']).hours, 12)
})

test('CLI: мусорный порог и будущий снимок дают отказ, а не «свежий»', () => {
  const dir = mkdtempSync(join(tmpdir(), 'analytics-fresh-'))
  try {
    const file = join(dir, 'analytics.json')
    writeFileSync(file, JSON.stringify({ generatedAt: '2099-01-01T00:00:00Z' }))
    const run = (args) => {
      try {
        execFileSync(process.execPath, [SELF, ...args], { stdio: 'pipe', encoding: 'utf8' })
        return 0
      } catch (error) {
        return { code: error.status, out: String(error.stderr) }
      }
    }
    assert.equal(run(['--file', file, '--max-hours', 'abc']).code, 2)
    const future = run(['--file', file, '--max-hours', '48'])
    assert.equal(future.code, 1)
    assert.match(future.out, /будущем/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
