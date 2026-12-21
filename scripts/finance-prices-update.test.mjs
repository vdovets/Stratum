import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseDeepSeekPricing, parseOpenRouterPrices, mergePriceUpdate, updatePrices } from './finance-prices-update.mjs'

const DS_HTML = '<html><body>PRICING 1M INPUT TOKENS (CACHE HIT) OFF-PEAK $0.003 $0.022 PEAK $0.006 $0.044 1M INPUT TOKENS (CACHE MISS) OFF-PEAK $0.15 $0.66 PEAK $0.3 $1.32 1M OUTPUT TOKENS OFF-PEAK $0.6 $1.98 PEAK $1.2 $3.96</body></html>'

test('parseDeepSeekPricing: peak-цены flash/v4-pro из официальной таблицы', () => {
  const p = parseDeepSeekPricing(DS_HTML)
  assert.deepEqual(p['deepseek-official/deepseek-flash'], { input: 0.3, cacheRead: 0.006, cacheWrite: 0, output: 1.2 })
  assert.deepEqual(p['deepseek-official/deepseek-v4-pro'], { input: 1.32, cacheRead: 0.044, cacheWrite: 0, output: 3.96 })
  assert.equal(parseDeepSeekPricing('<html>нет таблицы</html>'), null)
})

test('parseOpenRouterPrices: per-token → per-1M, только известные ключи', () => {
  const json = { data: [{ id: 'deepseek/deepseek-v4.1-flash-1214', pricing: { prompt: '0.000000034', completion: '0.0000006', input_cache_read: '0.0000000165' } }, { id: 'other/x', pricing: { prompt: '0.000001', completion: '0.000002' } }] }
  const p = parseOpenRouterPrices(json, { knownKeys: ['openrouter/deepseek/deepseek-v4.1-flash-1214'] })
  assert.equal(Object.keys(p).length, 1)
  assert.deepEqual(p['openrouter/deepseek/deepseek-v4.1-flash-1214'], { input: 0.034, cacheRead: 0.0165, cacheWrite: 0, output: 0.6 })
})

test('mergePriceUpdate: сохраняет прежние цены, source/checkedAt/lastSuccessAt/previousCheckedAt', () => {
  const existing = { checkedAt: '2026-12-16', prices: { 'openrouter/x': { input: 1, cacheRead: 0.1, cacheWrite: 0, output: 2 } } }
  const next = mergePriceUpdate(existing, { 'openrouter/x': { input: 0.5, cacheRead: 0.05, cacheWrite: 0, output: 1 } }, { checkedAt: '2026-12-21', fetchedAt: '2026-12-21T05:00:00Z' })
  assert.equal(next.checkedAt, '2026-12-21')
  assert.equal(next.lastSuccessAt, '2026-12-21T05:00:00Z')
  assert.equal(next.previousCheckedAt, '2026-12-16')
  assert.equal(next.prices['openrouter/x'].input, 0.5)
  assert.deepEqual(next.changed, ['openrouter/x'])
  assert.match(next.source, /api-docs\.deepseek\.com/)
  assert.match(next.source, /openrouter\.ai\/api\/v1\/models/)
})

test('updatePrices --apply: changed=0 не перезаписывает прайс-файл, статус пишется; changed>0 обновляет', async () => {
  const root = mkdtempSync(join(tmpdir(), 'prices-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  const file = join(root, 'docs', 'finance-prices.json')
  const existing = { schema: 'finance-prices/1', currency: 'USD', checkedAt: '2026-12-20', prices: { 'deepseek-official/deepseek-flash': { input: 0.3, cacheRead: 0.006, cacheWrite: 0, output: 1.2 }, 'deepseek-official/deepseek-v4-pro': { input: 1.32, cacheRead: 0.044, cacheWrite: 0, output: 3.96 }, 'openrouter/x': { input: 1, cacheRead: 0, cacheWrite: 0, output: 2 } } }
  const original = JSON.stringify(existing, null, 2) + '\n'
  writeFileSync(file, original)
  const html = 'PRICING 1M INPUT TOKENS (CACHE HIT) OFF-PEAK $0.003 $0.022 PEAK $0.006 $0.044 1M INPUT TOKENS (CACHE MISS) OFF-PEAK $0.15 $0.66 PEAK $0.3 $1.32 1M OUTPUT TOKENS OFF-PEAK $0.6 $1.98 PEAK $1.2 $3.96'
  const same = { data: [{ id: 'x', pricing: { prompt: '0.000001', completion: '0.000002' } }] }
  const fake = async (url) => ({ ok: true, text: async () => String(url).includes('deepseek') ? html : JSON.stringify(same) })
  const r1 = await updatePrices({ root, fetchImpl: fake, now: new Date('2026-12-21T00:00:00Z'), apply: true })
  assert.equal(r1.ok, true)
  assert.deepEqual(r1.changed, [])
  assert.equal(readFileSync(file, 'utf8'), original, 'changed=0 не трогает прайс-файл')
  assert.equal(JSON.parse(readFileSync(join(root, 'var', 'finance', 'prices-update-status.json'), 'utf8')).ok, true)
  const changed = { data: [{ id: 'x', pricing: { prompt: '0.000002', completion: '0.000004' } }] }
  const fake2 = async (url) => ({ ok: true, text: async () => String(url).includes('deepseek') ? html : JSON.stringify(changed) })
  const r2 = await updatePrices({ root, fetchImpl: fake2, now: new Date('2026-12-21T01:00:00Z'), apply: true })
  assert.equal(r2.ok, true)
  assert.deepEqual(r2.changed, ['openrouter/x'])
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).prices['openrouter/x'].input, 2)
  rmSync(root, { recursive: true, force: true })
})
