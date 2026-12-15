import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import {
  SCHEMA,
  mskDay,
  parsePrices,
  readSessionText,
  aggregate,
  classifySession,
  buildSnapshot,
  summarize,
} from '../core.mjs'

const T1 = Date.parse('2026-12-15T22:30:00Z') // 2026-12-16 01:30 MSK
const T2 = Date.parse('2026-12-15T20:00:00Z') // 2026-12-15 23:00 MSK
const NOW = Date.parse('2026-12-16T00:00:00Z')

function event(type, time, data) {
  return JSON.stringify({ type, time, data })
}

function logLines({ id, title, parentSession, depth, model = 'deepseek-flash', usage = [] }) {
  const lines = [
    JSON.stringify({
      type: 'session',
      time: usage[0]?.time || T2,
      data: {
        type: 'session', version: 4, id, createdAt: new Date(T2).toISOString(),
        cwd: '/workspace', parentSession: parentSession || '', delegationDepth: depth || 0, agentPreset: 'default',
      },
    }),
    event('session/title', T2, { title }),
    event('request/context', T2, { provider: 'deepseek-official', model }),
  ]
  for (const row of usage) {
    lines.push(JSON.stringify({
      type: 'assistant/message',
      time: row.time,
      data: { usage: row.usage },
    }))
  }
  return lines.join('\n')
}

const PRICES = parsePrices({
  prices: {
    'deepseek-official/deepseek-flash': { input: 1, cacheRead: 0.1, cacheWrite: 2, output: 4 },
  },
})
const TASKS = [
  { id: 'recon', title: 'Кросс-тест', kind: 'dsh' },
  { id: 'github', title: 'GitHub-цикл', kind: 'dsh' },
  { id: 'backup', title: 'Бэкап', kind: 'host' },
]

test('mskDay uses Europe/Moscow midnight', () => {
  assert.equal(mskDay(T2), '2026-12-15')
  assert.equal(mskDay(T1), '2026-12-16')
  assert.equal(mskDay(Date.parse('2026-12-15T21:00:00Z')), '2026-12-16')
  assert.equal(mskDay('nope'), '')
})

test('parsePrices accepts complete rows and drops malformed ones', () => {
  assert.deepEqual(PRICES['deepseek-official/deepseek-flash'], { input: 1, cacheRead: 0.1, cacheWrite: 2, output: 4 })
  const bad = parsePrices({ prices: { a: { input: 1 }, b: { input: -1, cacheRead: 0, cacheWrite: 0, output: 0 } } })
  assert.deepEqual(bad, {})
})

test('readSessionText attributes per-day and per-model usage, price and cache', () => {
  const log = logLines({
    id: 'root-id', title: 'Кросс-тест', usage: [
      { time: T1, usage: { inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 100, outputTokens: 500, totalTokens: 3600 } },
      { time: T2, usage: { inputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 1000, totalTokens: 1500 } },
    ],
  })
  const s = readSessionText(log, { id: 'root-id', prices: PRICES, now: NOW })
  assert.equal(s.title, 'Кросс-тест')
  assert.equal(s.requests, 2)
  assert.equal(s.tokens.total, 5100)
  assert.equal(s.tokens.cacheRead, 2000)
  assert.equal(s.costUsd.toFixed(4), '0.0079')
  assert.equal(s.unpricedRequests, 0)
  assert.deepEqual([...s.byDay.keys()].sort(), ['2026-12-15', '2026-12-16'])
  assert.equal(s.byDay.get('2026-12-16').tokens.total, 3600)
  assert.equal([...s.byModel.keys()][0], 'deepseek-official/deepseek-flash')
})

test('aggregate keeps scheduled/unclassified/subagents and top-up balance separate', () => {
  const root = readSessionText(logLines({
    id: 'root-id', title: 'Кросс-тест', usage: [
      { time: T1, usage: { inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 100, outputTokens: 500 } },
      { time: T2, usage: { inputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 1000 } },
    ],
  }), { id: 'root-id', prices: PRICES, now: NOW })
  const child = readSessionText(logLines({
    id: 'child-id', title: 'Кросс-тест', parentSession: 'root-id', depth: 1, usage: [
      { time: T2, usage: { inputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
    ],
  }), { id: 'child-id', prices: PRICES, now: NOW })
  const interactive = readSessionText(logLines({
    id: 'chat-id', title: 'Обычный чат', usage: [
      { time: T2, usage: { inputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
    ],
  }), { id: 'chat-id', prices: PRICES, now: NOW })
  const snap = aggregate([root, child, interactive], {
    prices: PRICES,
    tasks: TASKS,
    topups: [{ date: '2026-12-16', provider: 'deepseek-official', account: 'main', amount: 10, currency: 'USD' }],
    now: NOW,
    days: 30,
  })
  assert.equal(snap.schema, SCHEMA)
  assert.equal(snap.totals.sessions, 3)
  assert.equal(snap.totals.requests, 4)
  assert.equal(snap.scheduled.sessions, 2)
  assert.equal(snap.unclassified.sessions, 1)
  assert.equal(snap.subagents.sessions, 1)
  assert.equal(snap.subagents.tokens, 100)
  assert.equal(snap.unclassified.tokens, 10)
  assert.equal(snap.byDay.length, 2)
  assert.equal(snap.byModel[0].key, 'deepseek-official/deepseek-flash')
  assert.equal(snap.accounts[0].provider, 'deepseek-official')
  assert.equal(snap.accounts[0].topups, 10)
  assert.ok(snap.accounts[0].remainingUsd < 10)
  assert.equal(snap.totals.costUsd != null, true)
})

test('missing price is honest: totals cost null, partial cost kept', () => {
  const s = readSessionText(logLines({
    id: 'unknown-id', title: 'Обычный чат', model: 'deepseek-unknown', usage: [
      { time: T2, usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
    ],
  }), { id: 'unknown-id', prices: PRICES, now: NOW })
  const snap = aggregate([s], { prices: PRICES, tasks: TASKS, topups: [{ provider: 'deepseek-official', amount: 10 }], now: NOW })
  assert.equal(s.unpricedRequests, 1)
  assert.equal(snap.totals.costUsd, null)
  assert.equal(snap.totals.partialCostUsd, 0)
  assert.equal(snap.sessions[0].costUsd, null)
  assert.equal(snap.accounts[0].remainingUsd, null)
  assert.match(summarize(snap), /нет цены/)
})

test('classifySession matches DSH task titles only and ignores host tasks', () => {
  assert.equal(classifySession({ title: 'Кросс-тест — отчёт' }, TASKS).scheduled, true)
  assert.equal(classifySession({ title: 'Бэкап' }, TASKS).scheduled, false)
  assert.equal(classifySession({ title: '' }, TASKS).scheduled, false)
})

test('buildSnapshot reads zstd session logs, tasks, prices and top-ups', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-test-'))
  try {
    const sessions = join(dir, 'sessions')
    const make = (name, text) => {
      const p = join(sessions, name)
      mkdirSync(p, { recursive: true })
      writeFileSync(join(p, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(text)))
    }
    make('root-id', logLines({
      id: 'root-id', title: 'Кросс-тест', usage: [
        { time: T1, usage: { inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 100, outputTokens: 500 } },
      ],
    }))
    make('child-id', logLines({
      id: 'child-id', title: 'Кросс-тест', parentSession: 'root-id', depth: 1, usage: [
        { time: T2, usage: { inputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
      ],
    }))
    const tasksFile = join(dir, 'tasks.json')
    const pricesFile = join(dir, 'prices.json')
    const topupsFile = join(dir, 'topups.json')
    writeFileSync(tasksFile, JSON.stringify({ tasks: TASKS }))
    writeFileSync(pricesFile, JSON.stringify({ prices: { 'deepseek-flash': { input: 1, cacheRead: 0.1, cacheWrite: 2, output: 4 } } }))
    writeFileSync(topupsFile, JSON.stringify([{ provider: 'deepseek-official', amount: 10, currency: 'USD' }]))
    const snap = buildSnapshot({ sessionsDir: sessions, tasksFile, pricesFile, topupsFile, now: NOW, days: 30 })
    assert.equal(snap.totals.sessions, 2)
    assert.equal(snap.totals.tokens.total, 3700)
    assert.equal(snap.subagents.sessions, 1)
    assert.equal(snap.sessions.find((s) => s.id === 'root-id').title, 'Кросс-тест')
    assert.equal(snap.scheduled.sessions, 2)
    assert.equal(snap.scheduled.classifier.kind, 'dsh')
    assert.deepEqual(snap.scheduled.classifier.titles, ['Кросс-тест', 'GitHub-цикл'])
    assert.equal(snap.totals.unpricedRequests, 0)
    assert.equal(snap.accounts[0].topups, 10)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('window excludes old usage and keeps an honest empty snapshot', () => {
  const old = readSessionText(logLines({
    id: 'old-id', title: 'Кросс-тест', usage: [
      { time: Date.parse('2025-01-01T00:00:00Z'), usage: { inputTokens: 1000, outputTokens: 0 } },
    ],
  }), { id: 'old-id', prices: PRICES, now: NOW, sinceMs: NOW - 30 * 86400000 })
  const snap = aggregate([old], { prices: PRICES, tasks: TASKS, now: NOW, days: 30 })
  assert.equal(old.requests, 0)
  assert.equal(snap.totals.sessions, 0)
  assert.equal(snap.totals.costUsd, 0)
  assert.equal(snap.totals.tokens.total, 0)
  assert.equal(snap.scheduled.share, null)
})
