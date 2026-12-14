/**
 * @file scripts/memory-quality.test.mjs
 * @role Тесты раздела memory в docs/spiral/state.json: базовая линия, последний
 *       прогон, дельта и сохранение чужих полей состояния. Без сети.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { memoryStateFromRuns, updateSpiralState, pickRun, summarize, cosRank } from './memory-quality.mjs'
import { SMOKE_QUESTIONS, EXPANDED_QUESTIONS, NEGATIVE_QUESTIONS } from './memory-questions.mjs'

const base = {
  at: '2026-12-13T01:49:40.710Z',
  seconds: 7.1,
  questions: 12,
  hit1: 4,
  hit5: 10,
  mrr: 0.471,
  tokens_per_query: 2329,
  rows: [{ q: 'x', expect: 'docs/a.md', rank: 1, tokens: 100, top: [] }],
}
const next = {
  ...base,
  at: '2026-12-20T19:00:00.000Z',
  seconds: 9.2,
  hit1: 8,
  hit5: 11,
  mrr: 0.65,
  tokens_per_query: 2300,
}

test('memoryStateFromRuns: baseline, latest и дельта', () => {
  const memory = memoryStateFromRuns([base, next], { now: '2026-12-20T19:00:00.000Z' })
  assert.equal(memory.questions, 12)
  assert.deepEqual(memory.baseline, pickRun(base))
  assert.deepEqual(memory.latest, pickRun(next))
  assert.deepEqual(memory.delta, { hit1: 4, hit5: 1, mrr: 0.179, tokens_per_query: -29 })
  assert.equal(memory.runs.length, 2)
  assert.equal(memory.runs[0].at, base.at)
  assert.equal(memory.runs[0].rows, undefined, 'построчные данные остаются в журнале')
})

test('memoryStateFromRuns: пусто → null', () => {
  assert.equal(memoryStateFromRuns([]), null)
  assert.equal(memoryStateFromRuns(null), null)
})

test('updateSpiralState сохраняет чужие поля и пишет memory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-state-'))
  try {
    const file = join(dir, 'state.json')
    writeFileSync(file, JSON.stringify({ version: 1, stage: 'S1', metrics: { sessions: 7 }, runs: [] }))
    assert.equal(updateSpiralState([base, next], { stateFile: file, now: '2026-12-20T19:00:00.000Z' }), true)
    const state = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(state.version, 1)
    assert.equal(state.stage, 'S1')
    assert.equal(state.metrics.sessions, 7)
    assert.equal(state.memory.latest.hit1, 8)
    assert.equal(state.memory.delta.hit1, 4)
    assert.equal(state.memory.baseline.at, base.at)
    assert.equal(updateSpiralState([], { stateFile: file }), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('старые функции качества не сломаны: cosRank и summarize', () => {
  assert.equal(cosRank([{ path: 'docs/a.md' }, { path: 'docs/b.md' }], 'docs/b.md'), 2)
  assert.equal(cosRank([{ path: 'docs/a.md' }], 'docs/z.md'), 0)
  const sum = summarize([
    { rank: 1, tokens: 100 },
    { rank: 3, tokens: 200 },
    { rank: 0, tokens: 300 },
  ])
  assert.equal(sum.hit1, 1)
  assert.equal(sum.hit5, 2)
  assert.equal(sum.questions, 3)
  assert.equal(sum.tokens_per_query, 200)
})

test('наборы: smoke 12 неизменных, expanded 30 положительных и 3 отрицательных', () => {
  assert.equal(SMOKE_QUESTIONS.length, 12)
  assert.equal(EXPANDED_QUESTIONS.length, 30)
  assert.equal(NEGATIVE_QUESTIONS.length, 3)
  assert.ok(EXPANDED_QUESTIONS.every((item) => item.q && item.expect), 'у каждого положительного есть ожидаемый документ')
  assert.ok(NEGATIVE_QUESTIONS.every((item) => item.q), 'отрицательные — это вопросы без expect')
})

test('updateSpiralState: отдельный раздел для expanded', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-state-'))
  try {
    const file = join(dir, 'state.json')
    writeFileSync(file, JSON.stringify({ version: 1 }))
    assert.equal(updateSpiralState([base, next], { stateFile: file, stateKey: 'memory_expanded', now: '2026-12-20T19:00:00.000Z' }), true)
    const state = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(state.memory_expanded.latest.hit1, 8)
    assert.equal(state.memory, undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
