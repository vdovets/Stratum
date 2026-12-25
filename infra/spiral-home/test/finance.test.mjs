import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { financeData, writeFinanceSnapshot } from '../index.js'

test('financeData returns snapshot, pricing metadata and provider balance without leaking the key', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-finance-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'docs', 'finance-prices.json'), JSON.stringify({
      source: 'https://example.test/prices', checkedAt: '2026-12-16', note: 'test',
      prices: { 'deepseek-official/deepseek-flash': { input: 1, cacheRead: 0, cacheWrite: 0, output: 2 } },
    }))
    writeFileSync(join(root, 'docs', 'tasks.json'), JSON.stringify({ tasks: [] }))
    const secret = join(root, 'deepseek.env')
    writeFileSync(secret, 'DEEPSEEK_API_KEY=secret-value-for-test\n')
    const sessionDir = join(root, 'sessions', 'ws', 'root-id')
    mkdirSync(sessionDir, { recursive: true })
    writeFileSync(join(sessionDir, 'session.v4.jsonl.zstd'), Buffer.from('not-zstd'))
    const calls = []
    const result = await financeData({
      root,
      now: Date.parse('2026-12-16T00:00:00Z'),
      sessionsDir: join(root, 'sessions'),
      secretFiles: { deepseek: secret, openrouter: '' },
      fetchImpl: async (url, options) => {
        calls.push({ url, auth: options.headers.authorization })
        return {
          ok: true,
          json: async () => ({ is_available: true, balance_infos: [{ currency: 'USD', total_balance: '10', granted_balance: '0', topped_up_balance: '10' }] }),
        }
      },
    })
    assert.equal(result.ok, true)
    assert.equal(result.version, '0.22.1')
    assert.equal(result.snapshot.schema, 'finance-snapshot/1')
    assert.equal(result.pricing.source, 'https://example.test/prices')
    assert.equal(result.balances.length, 1)
    assert.equal(result.balances[0].provider, 'deepseek-official')
    assert.equal(result.errors.length, 0)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://api.deepseek.com/user/balance')
    assert.ok(!JSON.stringify(result).includes('secret-value-for-test'))
    assert.ok(!JSON.stringify(result).includes('DEEPSEEK_API_KEY'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('writeFinanceSnapshot rebuilds snapshot atomically; stale is flagged until refresh', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-finance-refresh-'))
  try {
    mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
    writeFileSync(join(root, 'docs', 'finance-prices.json'), JSON.stringify({ source: 'test', prices: {} }))
    writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [] }))
    const sessionsDir = join(root, 'sessions')
    mkdirSync(sessionsDir, { recursive: true })
    const file = join(root, 'var', 'finance', 'snapshot.json')
    writeFinanceSnapshot({ root, now: Date.now(), sessionsDir, snapshotFile: file })
    assert.ok(existsSync(file))
    const written = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(written.schema, 'finance-snapshot/1')
    const mtime = statSync(file).mtimeMs
    const stale = await financeData({ root, now: mtime + 16 * 60 * 1000, sessionsDir, secretFiles: { deepseek: '', openrouter: '' }, snapshotFile: file, fetchImpl: async () => { throw new Error('no network') } })
    assert.equal(stale.snapshotSource, 'file')
    assert.equal(stale.snapshotStale, true)
    writeFinanceSnapshot({ root, now: Date.now() + 1000, sessionsDir, snapshotFile: file })
    const mtime2 = statSync(file).mtimeMs
    const fresh = await financeData({ root, now: mtime2 + 1000, sessionsDir, secretFiles: { deepseek: '', openrouter: '' }, snapshotFile: file, fetchImpl: async () => { throw new Error('no network') } })
    assert.equal(fresh.snapshotStale, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('financeData keeps snapshot when balance provider fails; retry returns error without crashing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-finance-retry-'))
  try {
    mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
    writeFileSync(join(root, 'docs', 'finance-prices.json'), JSON.stringify({ source: 'test', prices: {} }))
    writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [] }))
    const secret = join(root, 'deepseek.env')
    writeFileSync(secret, 'DEEPSEEK_API_KEY=secret-test\n')
    const result = await financeData({
      root, now: Date.parse('2026-12-16T00:00:00Z'), sessionsDir: join(root, 'sessions'),
      secretFiles: { deepseek: secret, openrouter: '' },
      fetchImpl: async () => { throw new Error('offline') },
    })
    assert.equal(result.ok, true)
    assert.equal(result.balances.length, 0)
    assert.deepEqual(result.errors, ['deepseek: баланс недоступен'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('financeData asks both balance providers in parallel', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-finance-parallel-'))
  try {
    mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
    writeFileSync(join(root, 'docs', 'finance-prices.json'), JSON.stringify({ source: 'test', prices: {} }))
    writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [] }))
    const ds = join(root, 'deepseek.env')
    const or = join(root, 'openrouter.env')
    writeFileSync(ds, 'DEEPSEEK_API_KEY=ds-secret\n')
    writeFileSync(or, 'OPENROUTER_API_KEY=or-secret\n')
    const waiters = []
    const p = financeData({
      root, now: Date.parse('2026-12-16T00:00:00Z'), sessionsDir: join(root, 'sessions'),
      secretFiles: { deepseek: ds, openrouter: or },
      fetchImpl: (url) => new Promise((resolve) => waiters.push({ url, resolve })),
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(waiters.length, 2, 'оба провайдера должны стартовать до ответа первого')
    for (const w of waiters) {
      w.resolve({
        ok: true,
        json: async () => w.url.includes('deepseek')
          ? { is_available: true, balance_infos: [{ currency: 'USD', total_balance: '10', granted_balance: '0', topped_up_balance: '10' }] }
          : { data: { total_credits: 5, total_usage: 2 } },
      })
    }
    const result = await p
    assert.equal(result.balances.length, 2)
    assert.equal(result.errors.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
