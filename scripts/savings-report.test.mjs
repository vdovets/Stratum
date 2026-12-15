import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRuns, estimateSavings, percentDelta, formatReport } from './savings-report.mjs'

const runsText = [
  JSON.stringify({ ts: '2026-12-10T09:00:00+03:00', task: 'pr-behind', code: 0 }),
  JSON.stringify({ ts: '2026-12-11T09:00:00+03:00', task: 'pr-behind', code: 0 }),
  JSON.stringify({ ts: '2026-12-12T09:00:00+03:00', task: 'audit', code: 2 }),
  '',
].join('\n')

test('parseRuns: окно since, успешные/сбои, группировка', () => {
  const all = parseRuns(runsText, '2026-12-09T00:00:00Z')
  assert.equal(all.total, 3)
  assert.equal(all.ok, 2)
  assert.equal(all.failed, 1)
  assert.deepEqual(all.byTask, { 'pr-behind': 2, audit: 1 })

  const late = parseRuns(runsText, '2026-12-11T00:00:00+03:00')
  assert.equal(late.total, 2)
  assert.equal(late.ok, 1)
  assert.equal(late.failed, 1)
})

test('parseRuns: мусор и пустой ввод не ломают подсчёт', () => {
  const r = parseRuns('не json\n{"x":1}\n', '2026-01-01T00:00:00Z')
  assert.equal(r.total, 0)
  assert.equal(r.ok, 0)
})

test('estimateSavings: токены и оценка $ по базе', () => {
  const baseline = {
    totals: { requests: 1000, avgPrompt: 300000, input: 1000, cacheRead: 999000, output: 500000 },
  }
  const e = estimateSavings({ ok: 10, total: 10, failed: 0, byTask: {} }, baseline)
  assert.equal(e.runs, 10)
  assert.equal(e.perRunTokens, 300500)
  assert.equal(e.tokens, 3005000)
  assert.ok(e.usd > 0 && e.usd < 1, 'кэш-чтение почти всё, оценка должна быть маленькой')
  assert.match(e.assumptions, /DeepSeek Flash/)
})

test('estimateSavings: нет запусков — нулевая экономия', () => {
  const e = estimateSavings({ ok: 0 }, { totals: { requests: 10, avgPrompt: 100, input: 10, cacheRead: 90, output: 50 } })
  assert.equal(e.tokens, 0)
  assert.equal(e.usd, 0)
})

test('percentDelta: база и ноль', () => {
  assert.equal(percentDelta(50, 100), -50)
  assert.equal(percentDelta(200, 100), 100)
  assert.equal(percentDelta(10, 0), null)
})

test('formatReport: есть запуски, оценка и база', () => {
  const current = { windowSince: '2026-12-10T00:00:00Z', medianDay: 500000000, totals: { sessions: 5, requests: 100 } }
  const baseline = { takenAt: '2026-12-16', windowDays: 14, medianDay: 600000000, totals: { avgPrompt: 300000 } }
  const runs = { total: 12, ok: 11, failed: 1, byTask: { 'pr-behind': 10, audit: 2 } }
  const estimate = { runs: 11, tokens: 3300000, perRunTokens: 300000, usd: 0.1, assumptions: 'допущение' }
  const text = formatReport({ current, baseline, runs, estimate, days: 7, baselineTakenAt: '2026-12-16' })
  assert.match(text, /Сэкономлено за 7 дн/)
  assert.match(text, /Запусков без модели: 12 \(успешно 11, сбоев 1\)/)
  assert.match(text, /pr-behind 10/)
  assert.match(text, /≈ \$0\.10/)
  assert.match(text, /База \(2026-12-16, 14 дн\.\)/)
  assert.match(text, /−16\.7%/)
})

test('formatReport: нет журнала и нет базы — честные заглушки', () => {
  const current = { windowSince: '2026-12-10T00:00:00Z', medianDay: 1, totals: { sessions: 1, requests: 1 } }
  const baseline = { takenAt: null, medianDay: 0, totals: {} }
  const runs = parseRuns('', '2026-12-10T00:00:00Z')
  const estimate = { runs: 0, tokens: 0, perRunTokens: 0, usd: 0, assumptions: '' }
  const text = formatReport({ current, baseline, runs, estimate, days: 7, baselineTakenAt: null })
  assert.match(text, /журнала запусков пока нет/)
  assert.match(text, /пока нет запусков/)
  assert.doesNotMatch(text, /База \(/)
})
