import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { financeData } from '../index.js'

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
    assert.equal(result.version, '0.19.0')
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
