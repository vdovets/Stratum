import test from 'node:test'
import assert from 'node:assert/strict'
import { buildExport, buildExtras, median } from '../infra/spiral-finance/extras.mjs'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const snapshot = {
  generatedAt: '2026-12-21T12:00:00.000Z',
  totals: { costUsd: 12, cacheSavingsUsd: 4.5 },
  scheduled: { share: 0.25 },
  unclassified: { share: 0.75 },
  subagents: { share: 0.1 },
  byDay: [
    { day: '2026-12-19', costUsd: 1 }, { day: '2026-12-20', costUsd: 2 }, { day: '2026-12-21', costUsd: 9 },
  ],
  sessions: [
    { id: 's1', title: 'малая', model: 'm', provider: 'p', firstAt: NOW - 3600000, requests: 2, tokens: { total: 100 }, costUsd: 1 },
    { id: 's2', title: 'крупная, "кавычки"', model: 'm', provider: 'p', firstAt: NOW - 7200000, requests: 4, tokens: { total: 300 }, costUsd: 9 },
    { id: 's3', title: 'средняя', model: 'm', provider: 'p', firstAt: NOW - 5400000, requests: 2, tokens: { total: 150 }, costUsd: 2 },
  ],
}

test('median: чёт/нечет и пусто', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
  assert.equal(median([]), null)
})

test('buildExtras: бюджет не задан — честно, ориентир 2× медианы; аномалии по дням/сессиям', () => {
  const ex = buildExtras(snapshot, { now: NOW, budget: null })
  assert.equal(ex.schema, 'finance-extras/1')
  assert.equal(ex.budget.status, 'не задан')
  assert.equal(ex.budget.monthlyUsd, null)
  assert.equal(ex.budget.referenceUsd, 4)
  assert.match(ex.budget.referenceNote, /2× медианы/)
  assert.ok(ex.anomalies.some((a) => a.kind === 'day' && a.id === '2026-12-21' && a.ratio === 4.5))
  assert.ok(ex.anomalies.some((a) => a.kind === 'session' && a.id === 's2'))
  assert.equal(ex.anomaliesCount, 2)
  assert.equal(ex.savings.cacheEffectUsd, 4.5)
  assert.match(ex.savings.cacheNote, /не заслуга/)
  assert.equal(ex.savings.pluginEffect.status, 'не измерено')
  assert.ok(ex.alerts.some((a) => /бюджет не задан/.test(a.message)))
})

test('buildExtras: бюджет задан — остаток/порог 80%/превышение', () => {
  const ex = buildExtras(snapshot, { now: NOW, budget: { monthlyUsd: 10 } })
  assert.equal(ex.budget.status, 'превышен')
  assert.equal(ex.budget.remainingUsd, -2)
  assert.ok(ex.alerts.some((a) => a.kind === 'budget' && /превышен/.test(a.message)))
  const half = buildExtras(snapshot, { now: NOW, budget: { monthlyUsd: 36 } })
  assert.equal(half.budget.status, 'задан')
  assert.equal(half.budget.remainingUsd, 24)
})

test('buildExtras: пустые данные — честно пусто, без ложных нулей', () => {
  const ex = buildExtras({ totals: { costUsd: null }, byDay: [], sessions: [] }, { budget: null })
  assert.equal(ex.budget.status, 'не задан')
  assert.equal(ex.budget.spentUsd, null)
  assert.equal(ex.budget.referenceUsd, null)
  assert.equal(ex.anomaliesCount, 0)
  assert.match(ex.anomalies[0].message, /честно пусто/)
  assert.equal(ex.savings.cacheEffectUsd, null)
})

test('buildExport: CSV экранирует кавычки/запятые, MSK-дата; JSON и период', () => {
  const csv = buildExport(snapshot, { format: 'csv', days: 30 })
  assert.equal(csv.meta.timezone, 'Europe/Moscow')
  assert.match(csv.body, /^id,date_msk,title,model,provider,scheduled,subagent,task_id,requests,tokens,cost_usd,unpriced/m)
  assert.match(csv.body, /"крупная, ""кавычки"""/)
  assert.match(csv.body, /2026-12-21/)
  const json = JSON.parse(buildExport(snapshot, { format: 'json', from: '2026-12-21', to: '2026-12-21' }).body)
  assert.equal(json.meta.period.timezone, 'Europe/Moscow')
  assert.equal(json.rows.length, 3)
  assert.equal(json.rows[0].dateMsk, '2026-12-21')
  const empty = JSON.parse(buildExport(snapshot, { format: 'json', from: '2026-12-01', to: '2026-12-02' }).body)
  assert.equal(empty.rows.length, 0)
})
