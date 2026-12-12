/**
 * @file scripts/circle-metric.test.mjs
 * @role Метрика круга: окно по датам, доля повторов, вердикт и код возврата.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countLines, measure, verdict } from './circle-metric.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'circle-metric.mjs')
const now = new Date('2026-12-13T00:00:00Z')

const backlog = [
  '# Бэклог',
  '- [x] P2. 2026-12-10: закрытый в окне — сделано',
  '- [x] P3. 2026-11-01: старый, вне окна',
  '- [ ] P3. 2026-12-12: открытый в окне',
  '- **P1. Ждёт владельца: без даты** — не считается',
].join('\n')

const incident = (at, repeat = null, cls = 'process') => ({ at, repeat_of: repeat, class: cls })

test('countLines: окно по дате, строки без даты не считаются', () => {
  const { closed, open } = countLines(backlog, '2026-12-05')
  assert.equal(closed.length, 1)
  assert.equal(open.length, 1)
})

test('measure: считает повторы и долю от инцидентов окна', () => {
  const result = measure({
    backlog,
    incidents: [
      incident('2026-12-10T10:00:00+03:00', 'S-1'),
      incident('2026-12-11T10:00:00+03:00'),
      incident('2026-11-01T10:00:00+03:00', 'S-2'),
    ],
    now,
  })
  assert.equal(result.closed, 1)
  assert.equal(result.open, 1)
  assert.equal(result.incidents, 2)
  assert.equal(result.repeats, 1)
  assert.equal(result.repeatShare, 0.5)
  assert.equal(result.classes.process, 1)
})

test('verdict: круг — открыто не меньше закрытого', () => {
  const result = verdict({ open: 3, closed: 3, repeatShare: 0 })
  assert.equal(result.circle, true)
  assert.match(result.reasons.join(' '), /открыто 3 ≥ закрыто 3/)
})

test('verdict: круг — повторов 40 % и больше', () => {
  assert.equal(verdict({ open: 1, closed: 5, repeatShare: 0.4 }).circle, true)
  assert.equal(verdict({ open: 1, closed: 5, repeatShare: 0.39 }).circle, false)
})

test('CLI: --days без числа — отказ с кодом 2', () => {
  const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
  assert.equal(run(['--days', 'abc']).status, 2)
  assert.equal(run(['--days', '0']).status, 2)
})
