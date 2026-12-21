#!/usr/bin/env node
/**
 * @file scripts/finance-prices-update.mjs
 * @role Автообновление официальных прайсов (DeepSeek docs + OpenRouter models API)
 *       на хосте. Сохраняет source/checkedAt/lastSuccessAt; при недоступности —
 *       последний проверенный прайс и честный статус, без выдуманных цен.
 * @usage node scripts/finance-prices-update.mjs [--apply] [--json]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const SOURCES = {
  deepseek: 'https://api-docs.deepseek.com/quick_start/pricing',
  openrouter: 'https://openrouter.ai/api/v1/models',
}

function round(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Number(n.toFixed(6))
}

export function parseDeepSeekPricing(html) {
  const text = String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ')
  const m = text.match(/1M INPUT TOKENS \(CACHE HIT\)\s+OFF-PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)\s+PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)\s+1M INPUT TOKENS \(CACHE MISS\)\s+OFF-PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)\s+PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)\s+1M OUTPUT TOKENS\s+OFF-PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)\s+PEAK\s+\$([0-9.]+)\s+\$([0-9.]+)/i)
  if (!m) return null
  const [, , , hitFlashPeak, hitProPeak, , , missFlashPeak, missProPeak, , , outFlashPeak, outProPeak] = m.map(Number)
  const row = (input, cacheRead, output) => ({ input: round(input), cacheRead: round(cacheRead), cacheWrite: 0, output: round(output) })
  if (![hitFlashPeak, hitProPeak, missFlashPeak, missProPeak, outFlashPeak, outProPeak].every(Number.isFinite)) return null
  return {
    'deepseek-official/deepseek-flash': row(missFlashPeak, hitFlashPeak, outFlashPeak),
    'deepseek-official/deepseek-v4-pro': row(missProPeak, hitProPeak, outProPeak),
  }
}

export function parseOpenRouterPrices(data, { knownKeys = [] } = {}) {
  const models = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
  const known = new Set(knownKeys.map((k) => String(k).toLowerCase()))
  const out = {}
  for (const m of models) {
    if (!m || typeof m.id !== 'string' || !m.pricing) continue
    const key = `openrouter/${m.id}`
    if (known.size && !known.has(key.toLowerCase())) continue
    const prompt = Number(m.pricing.prompt)
    const completion = Number(m.pricing.completion)
    const cacheRead = Number(m.pricing.input_cache_read)
    const cacheWrite = Number(m.pricing.input_cache_write)
    if (!Number.isFinite(prompt) || !Number.isFinite(completion) || prompt < 0 || completion < 0) continue
    out[key] = {
      input: round(prompt * 1e6),
      cacheRead: Number.isFinite(cacheRead) && cacheRead >= 0 ? round(cacheRead * 1e6) : 0,
      cacheWrite: Number.isFinite(cacheWrite) && cacheWrite >= 0 ? round(cacheWrite * 1e6) : 0,
      output: round(completion * 1e6),
    }
  }
  return out
}

export function mergePriceUpdate(existing = {}, fetched = {}, { checkedAt, fetchedAt, sources = {} } = {}) {
  const base = existing && typeof existing === 'object' ? existing : {}
  const prices = { ...(base.prices && typeof base.prices === 'object' ? base.prices : {}) }
  const changed = []
  for (const [key, row] of Object.entries(fetched)) {
    if (!row) continue
    const prev = prices[key]
    if (!prev || ['input', 'cacheRead', 'cacheWrite', 'output'].some((f) => Number(prev[f]) !== Number(row[f]))) changed.push(key)
    prices[key] = { ...(prev || {}), ...row }
  }
  const anyFetched = Object.keys(fetched).length > 0
  return {
    schema: 'finance-prices/1',
    currency: base.currency || 'USD',
    source: `${SOURCES.deepseek}; ${SOURCES.openrouter}`,
    checkedAt: anyFetched ? checkedAt || new Date().toISOString().slice(0, 10) : (base.checkedAt || null),
    lastSuccessAt: anyFetched ? fetchedAt || new Date().toISOString() : (base.lastSuccessAt || null),
    previousCheckedAt: base.checkedAt || null,
    sources: { ...(base.sources || {}), ...sources },
    note: base.note || 'DeepSeek and OpenRouter public model prices per 1M tokens; DeepSeek peak (UTC Mon-Fri 01:00-04:00, 06:00-10:00); off-peak is half. Cache write is 0 unless listed. Missing models stay null/«нет цены».',
    prices,
    changed,
  }
}

async function fetchText(url, fetchImpl, timeoutMs = 15000) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
  const res = await fetchImpl(url, { headers: { accept: 'text/html,application/json' }, signal })
  if (!res.ok) throw new Error(`http ${res.status}`)
  return await res.text()
}

export async function updatePrices({ root = ROOT, fetchImpl = fetch, now = new Date(), apply = false } = {}) {
  const pricesFile = join(root, 'docs', 'finance-prices.json')
  const statusFile = join(root, 'var', 'finance', 'prices-update-status.json')
  let existing = {}
  try { existing = JSON.parse(readFileSync(pricesFile, 'utf8')) } catch {}
  const checkedAt = new Date(now).toISOString().slice(0, 10)
  const fetchedAt = new Date(now).toISOString()
  const sources = { ...(existing.sources || {}) }
  const errors = []
  const fetched = {}
  try {
    const html = await fetchText(SOURCES.deepseek, fetchImpl)
    const ds = parseDeepSeekPricing(html)
    if (!ds) throw new Error('не распознана таблица цен на странице DeepSeek')
    Object.assign(fetched, ds)
    sources.deepseek = { url: SOURCES.deepseek, ok: true, checkedAt, error: null }
  } catch (e) {
    errors.push('deepseek: ' + String((e && e.message) || e))
    sources.deepseek = { url: SOURCES.deepseek, ok: false, checkedAt: sources.deepseek?.checkedAt || existing.checkedAt || null, error: String((e && e.message) || e) }
  }
  try {
    const raw = await fetchText(SOURCES.openrouter, fetchImpl)
    const json = JSON.parse(raw)
    const knownKeys = Object.keys(existing.prices || {}).filter((k) => k.startsWith('openrouter/'))
    const or = parseOpenRouterPrices(json, { knownKeys })
    if (!Object.keys(or).length) throw new Error('в ответе OpenRouter нет цен для известных моделей')
    Object.assign(fetched, or)
    sources.openrouter = { url: SOURCES.openrouter, ok: true, checkedAt, error: null }
  } catch (e) {
    errors.push('openrouter: ' + String((e && e.message) || e))
    sources.openrouter = { url: SOURCES.openrouter, ok: false, checkedAt: sources.openrouter?.checkedAt || existing.checkedAt || null, error: String((e && e.message) || e) }
  }
  const ok = errors.length === 0
  const next = mergePriceUpdate(existing, fetched, { checkedAt, fetchedAt, sources })
  const status = {
    schema: 'finance-prices-status/1',
    at: fetchedAt,
    ok,
    errors,
    fetchedKeys: Object.keys(fetched),
    checkedAt: next.checkedAt || null,
    lastSuccessAt: next.lastSuccessAt || null,
    message: ok ? 'прайсы обновлены по официальным источникам' : (Object.keys(fetched).length ? 'частичное обновление; остальные цены — последний проверенный прайс с датой' : 'источники недоступны; оставлен последний проверенный прайс с датой, не выдумываем'),
  }
  if (apply) {
    mkdirSync(dirname(statusFile), { recursive: true })
    writeFileSync(statusFile, JSON.stringify(status, null, 2) + '\n')
    if (Object.keys(fetched).length && next.changed.length) {
      const write = { schema: 'finance-prices/1', currency: next.currency, source: next.source, checkedAt: next.checkedAt, lastSuccessAt: next.lastSuccessAt, previousCheckedAt: next.previousCheckedAt, sources: next.sources, note: next.note, prices: next.prices }
      writeFileSync(pricesFile, JSON.stringify(write, null, 2) + '\n')
    }
  }
  return { ok, status, next, pricesFile, statusFile, changed: next.changed }
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/finance-prices-update.mjs [--apply] [--json]')
    return 0
  }
  const res = await updatePrices({ apply: argv.includes('--apply'), fetchImpl: fetch })
  if (argv.includes('--json')) console.log(JSON.stringify({ ok: res.ok, status: res.status, checkedAt: res.next.checkedAt, changed: res.changed }, null, 2))
  else console.log(`${res.ok ? 'ok' : 'внимание'}: ${res.status.message}; checkedAt=${res.next.checkedAt || '—'}; изменено ${res.changed.length}; ${res.status.errors.join('; ') || 'ошибок нет'}`)
  return res.ok || res.changed.length ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
