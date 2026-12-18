/**
 * @file context-audit — read-only aggregation for the Spiral UI "Аудит" tab.
 * @role Pure transformation of token-report/context-budget/finance snapshots;
 *       never reads session logs in a request.
 * @invariants Missing data is null + honest empty; no writes, no network, no secrets.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SCHEMA = 'context-audit/1'

function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function share(part, total) {
  return total > 0 && part !== null ? part / total : null
}

/** Aggregate already-collected snapshots into the UI contract. */
export function buildAudit({ report, budget, finance, generatedAt = new Date().toISOString(), windowDays = 7 } = {}) {
  const t = report && report.totals
  if (!t || !Array.isArray(report.sessions)) {
    return { ok: false, schema: SCHEMA, generatedAt, windowDays, empty: 'нет данных: запустите scripts/context-audit.mjs --write' }
  }
  const input = num(t.input) ?? 0
  const cacheRead = num(t.cacheRead) ?? 0
  const cacheWrite = num(t.cacheWrite) ?? 0
  const output = num(t.output) ?? 0
  const prompt = input + cacheRead + cacheWrite
  const total = prompt + output
  const byServer = (Array.isArray(report.schema?.servers) ? report.schema.servers : []).map((row) => ({
    name: String(row.name || 'unknown'),
    tools: num(row.count) ?? 0,
    tokens: num(row.tokens) ?? 0,
    share: share(num(row.tokens), num(report.schema?.total) || 0),
  }))
  const known = {
    agents: num(budget?.agents?.tokens),
    skills: num(budget?.skills?.tokens),
    tools: num(budget?.schema?.core),
    mcp: num(budget?.schema?.mcp),
  }
  const knownTotal = Object.values(known).reduce((a, b) => a + (b ?? 0), 0)
  const avgPrompt = num(t.avgPrompt)
  const byPromptPart = {
    ...known,
    otherPrompt: avgPrompt !== null ? Math.max(0, avgPrompt - knownTotal) : null,
    note: 'agents/skills/tools/mcp — из context-budget; otherPrompt — оценка остатка среднего промпта',
  }
  const cacheHitRate = prompt > 0 ? cacheRead / prompt : null
  const financeTotals = finance && finance.totals
  const costEstimate = financeTotals && num(financeTotals.costUsd) !== null
    ? {
        usd: financeTotals.costUsd,
        perRequest: num(financeTotals.pricedRequests) > 0 ? financeTotals.costUsd / financeTotals.pricedRequests : null,
        perSession: num(financeTotals.sessions) > 0 ? financeTotals.costUsd / financeTotals.sessions : null,
        currency: 'USD',
        source: 'var/finance/snapshot.json',
        period: finance.period || null,
        note: 'стоимость из финансового снимка; период может отличаться от окна аудита',
      }
    : { usd: null, perRequest: null, perSession: null, currency: 'USD', source: null, note: 'нет цены/снимка — не оцениваем' }
  const schemaTokens = num(report.schema?.total) ?? 0
  const advice = []
  if (byServer.some((x) => x.name.startsWith('mcp:') && x.tokens > 2000)) advice.push('MCP-схема > 2k токенов: рассмотреть шлюз/пресеты (E6.14).')
  if (cacheHitRate !== null && cacheHitRate < 0.5) advice.push('Низкая доля кэш-чтения: проверить стабильность префикса и смену инструментов.')
  if (schemaTokens > 10000) advice.push(`Схема инструментов ~${schemaTokens} токенов: цель ≤2k через шлюз (E6.14).`)
  if (avgPrompt !== null && avgPrompt > 100000) advice.push('Средний промпт > 100k токенов: проверить бюджет сессии и handoff (E6.16).')
  if (known.agents !== null && known.agents > 5000) advice.push('AGENTS.md > 5k токенов: гигиена профиля (E6.17).')
  if (!advice.length) advice.push('Явных аномалий по текущим данным нет; смотреть детали ниже.')
  return {
    ok: true,
    sessions: Array.isArray(report.sessions) ? report.sessions.slice(0, 10) : [],
    schema: SCHEMA,
    generatedAt,
    windowDays: num(report.windowDays) ?? windowDays,
    source: { sessions: report.root || null, reportSince: report.windowSince || null },
    totals: {
      sessions: num(t.sessions) ?? 0,
      requests: num(t.requests) ?? 0,
      input, cacheRead, cacheWrite, output, total,
      avgPrompt,
    },
    cacheHitRate,
    byServer,
    schemaTotal: schemaTokens,
    byPromptPart,
    costEstimate,
    advice: advice.slice(0, 5),
    empty: null,
  }
}

/** Host route: read the precomputed snapshot only (never parse sessions in a request). */
export function readAudit(root, now = () => Date.now()) {
  const file = join(root, 'var', 'context-audit.json')
  if (!existsSync(file)) return { ok: false, schema: SCHEMA, generatedAt: new Date(now()).toISOString(), empty: 'нет данных: запустите scripts/context-audit.mjs --write' }
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!data || data.schema !== SCHEMA) return { ok: false, schema: SCHEMA, generatedAt: new Date(now()).toISOString(), empty: 'снимок аудита устарел/неверный формат' }
    return data
  } catch {
    return { ok: false, schema: SCHEMA, generatedAt: new Date(now()).toISOString(), empty: 'снимок аудита повреждён' }
  }
}
