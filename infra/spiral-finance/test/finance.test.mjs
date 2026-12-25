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
  readSessions,
  readSessionsRanges,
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

test('parsePrices rejects null/empty fields and negative values', () => {
  assert.deepEqual(parsePrices({ prices: { a: { input: 1, cacheRead: null, cacheWrite: 0, output: 0 } } }), {})
  assert.deepEqual(parsePrices({ prices: { a: { input: '', cacheRead: 0, cacheWrite: 0, output: 0 } } }), {})
  assert.deepEqual(parsePrices({ prices: { a: { input: 1 } } }), {})
  assert.deepEqual(parsePrices({ prices: { b: { input: -1, cacheRead: 0, cacheWrite: 0, output: 0 } } }), {})
})

test('request/header config is a provider/model fallback', () => {
  const lines = [
    JSON.stringify({ type: 'session', time: T2, data: { id: 'hdr', parentSession: '', delegationDepth: 0 } }),
    event('session/title', T2, { title: 'Обычный чат' }),
    JSON.stringify({ type: 'request/header', time: T2, data: { header: { config: { provider: 'deepseek-official', model: 'deepseek-flash' } } } }),
    JSON.stringify({ type: 'assistant/message', time: T2, data: { usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } } }),
  ].join('\n')
  const s = readSessionText(lines, { id: 'hdr', prices: PRICES, now: NOW })
  assert.equal(s.model, 'deepseek-flash')
  assert.equal(s.costUsd.toFixed(4), '0.0010')
})

test('unknown provider makes remaining balance null, not full top-up', () => {
  const lines = [
    JSON.stringify({ type: 'session', time: T2, data: { id: 'unknown-provider', parentSession: '', delegationDepth: 0 } }),
    event('assistant/message', T2, { usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } }),
  ].join('\n')
  const s = readSessionText(lines, { id: 'unknown-provider', prices: PRICES, now: NOW })
  const snap = aggregate([s], { prices: PRICES, tasks: TASKS, topups: [{ provider: 'deepseek-official', account: 'main', amount: 10, currency: 'USD' }], now: NOW })
  assert.equal(s.provider, 'unknown')
  assert.equal(snap.totals.costUsd, null)
  assert.equal(snap.accounts[0].remainingUsd, null)
  assert.equal(snap.accounts[0].account, 'main')
})

test('accounts stay separate by provider/account/currency and partial day cost is null', () => {
  const s = readSessionText(logLines({
    id: 'u', title: 'Обычный чат', model: 'deepseek-unknown', usage: [
      { time: T2, usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
    ],
  }), { id: 'u', prices: PRICES, now: NOW })
  const snap = aggregate([s], {
    prices: PRICES, tasks: TASKS, now: NOW, accountSessions: [],
    topups: [
      { provider: 'deepseek-official', account: 'a', currency: 'USD', amount: 10 },
      { provider: 'deepseek-official', account: 'b', currency: 'USD', amount: 5 },
      { provider: 'openrouter', account: 'a', currency: 'EUR', amount: 7 },
    ],
  })
  assert.equal(snap.accounts.length, 3)
  assert.equal(snap.accounts.find((a) => a.provider === 'deepseek-official' && a.account === 'a').remainingUsd, null)
  assert.equal(snap.accounts.find((a) => a.provider === 'openrouter').currency, 'EUR')
  assert.equal(snap.accounts.find((a) => a.provider === 'openrouter').remainingUsd, null)
  assert.equal(snap.byDay[0].costUsd, null)
  assert.equal(snap.byDay[0].partialCostUsd, 0)
  assert.equal(snap.byDay[0].unpriced, 1)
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

test('classifySession matches DSH task titles/sessionTitle without short-title false positives', () => {
  assert.equal(classifySession({ title: 'Кросс-тест' }, TASKS).scheduled, true)
  assert.equal(classifySession({ title: 'Бэкап' }, TASKS).scheduled, false)
  assert.equal(classifySession({ title: '' }, TASKS).scheduled, false)
  const live = [{ id: 'cross', title: 'Кросс-тест', sessionTitle: 'Еженедельный кросс-тест контура', kind: 'dsh' }]
  assert.equal(classifySession({ title: 'Еженедельный кросс-тест контура · 16.12' }, live).scheduled, true)
  assert.equal(classifySession({ title: 'Кросс-тест ресурсов портала' }, live).scheduled, false)
  assert.equal(classifySession({ title: 'Бэкап' }, [{ id: 'backup', title: 'Бэкап', kind: 'host' }]).scheduled, false)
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
    writeFileSync(pricesFile, JSON.stringify({ prices: { 'deepseek-official/deepseek-flash': { input: 1, cacheRead: 0.1, cacheWrite: 2, output: 4 } } }))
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

test('readSessionsRanges returns period and all-time rows from one file scan', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-finance-ranges-'))
  try {
    const dir = join(root, 'ws', 'session-demo')
    mkdirSync(dir, { recursive: true })
    const log = logLines({
      id: 'demo', title: 'Демо', usage: [
        { time: T2, usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
        { time: T1, usage: { inputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 } },
      ],
    })
    writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(log)))
    const ranges = readSessionsRanges(root, { prices: PRICES, now: NOW, allSinceMs: 0, periodSinceMs: T1 })
    assert.equal(ranges.all.length, 1)
    assert.equal(ranges.period.length, 1)
    assert.equal(ranges.all[0].requests, 2)
    assert.equal(ranges.period[0].requests, 1)
    assert.equal(readSessions(root, { sinceMs: 0, prices: PRICES, now: NOW }).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
