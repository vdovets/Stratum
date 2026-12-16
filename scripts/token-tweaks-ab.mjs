#!/usr/bin/env node
// A/B твиков экономии по журналам сессий: до/после точки включения.
// Только чтение; локальная ИИ (--local-ai) необязательна, с таймаутом и фолбэком.
//   node scripts/token-tweaks-ab.mjs [--after 2026-12-16T13:00:00Z] [--days 14] [--root /workspace] [--json] [--local-ai]
// Галка localAiExplain в var/token-tweaks.json включает черновик так же, как --local-ai; сбой не ломает отчёт.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'
import { AI_TIMEOUT_MS, AI_NUM_PREDICT } from '../infra/dsh-token-tweaks/ai.mjs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback }
export const DEFAULT_AFTER = '2026-12-16T13:00:00Z'

export function readSession(file) {
  const text = zstdDecompressSync(readFileSync(file)).toString('utf8')
  let title = '', first = 0, last = 0, requests = 0, promptSum = 0, outputSum = 0, header = null
  for (const line of text.split('\n')) {
    if (!line) continue
    let ev; try { ev = JSON.parse(line) } catch { continue }
    const t = Number(ev.time) || 0
    if (t) { if (!first || t < first) first = t; if (t > last) last = t }
    if (ev.type === 'session/title' && ev.data?.title) title = ev.data.title
    if (ev.type === 'request/header' && ev.data?.header) header = ev.data.header
    if (ev.type === 'assistant/message' && ev.data?.usage) {
      const u = ev.data.usage
      const prompt = (u.inputTokens || 0) + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0)
      requests += 1; promptSum += prompt; outputSum += u.outputTokens || 0
      if (t) { if (!first || t < first) first = t; if (t > last) last = t }
    }
  }
  const headerTokens = header?.tools ? Math.round(header.tools.reduce((n, x) => n + JSON.stringify(x).length, 0) / 4) : 0
  return { title, first, last, requests, promptSum, outputSum, total: promptSum + outputSum, headerTokens }
}

export function classify(sessions, afterMs) {
  const before = [], after = [], mixed = []
  for (const s of sessions) {
    if (!s.requests) continue
    if (s.last < afterMs) before.push(s)
    else if (s.first >= afterMs) after.push(s)
    else mixed.push(s)
  }
  return { before, after, mixed }
}

export function metrics(list) {
  const requests = list.reduce((n, s) => n + s.requests, 0)
  const promptSum = list.reduce((n, s) => n + s.promptSum, 0)
  const outputSum = list.reduce((n, s) => n + s.outputSum, 0)
  const schema = list.filter((s) => s.headerTokens).map((s) => s.headerTokens)
  return {
    sessions: list.length,
    longSessions: list.filter((s) => s.requests >= 10).length,
    requests,
    avgPrompt: requests ? Math.round(promptSum / requests) : 0,
    avgOutput: requests ? Math.round(outputSum / requests) : 0,
    totalTokens: promptSum + outputSum,
    avgRequestsPerSession: list.length ? Math.round(requests / list.length * 10) / 10 : 0,
    avgSchemaTokens: schema.length ? Math.round(schema.reduce((a, b) => a + b, 0) / schema.length) : 0,
  }
}

export function renderReport(classified, { afterIso, minLong = 10 } = {}) {
  const b = metrics(classified.before), a = metrics(classified.after)
  const pct = (x, y) => (y ? Math.round((x - y) / y * 100) : 0)
  const lines = [
    `A/B твиков (точка включения ${afterIso}):`,
    `до:    сессий ${b.sessions}, запросов ${b.requests}, ср. промпт ${b.avgPrompt}, выход/запрос ${b.avgOutput}, схема ${b.avgSchemaTokens} ток.`,
    `после: сессий ${a.sessions}, запросов ${a.requests}, ср. промпт ${a.avgPrompt}, выход/запрос ${a.avgOutput}, схема ${a.avgSchemaTokens} ток.`,
    `смешанных сессий (пересекли точку) — ${classified.mixed.length}, в сравнение не входят.`,
    `разница промпта: ${pct(a.avgPrompt, b.avgPrompt)}%, выхода: ${pct(a.avgOutput, b.avgOutput)}%, схемы: ${pct(a.avgSchemaTokens, b.avgSchemaTokens)}%.`,
    `для вывода нужно ≥${minLong} длинных сессий после (≥10 запросов); сейчас длинных ${a.longSessions} из ${a.sessions}.`,
  ]
  return lines
}

async function main() {
  const afterIso = opt('after', process.env.TWEAKS_AFTER || DEFAULT_AFTER)
  const afterMs = Date.parse(afterIso)
  if (!Number.isFinite(afterMs)) { console.error('неверная дата --after'); process.exit(2) }
  const days = Number(opt('days', 14))
  const since = Date.now() - days * 864e5
  const root = opt('sessions-dir', process.env.DSH_SESSIONS_DIR || path.join(process.env.DSH_HOME || path.join(homedir(), '.dsh'), 'sessions'))
  if (!existsSync(root)) { console.error('нет каталога сессий: ' + root); process.exit(2) }
  const sessions = []
  for (const ws of readdirSync(root)) {
    const dir = path.join(root, ws)
    let entries = []
    try { if (!statSync(dir).isDirectory()) continue; entries = readdirSync(dir) } catch { continue }
    for (const e of entries) {
      if (!e.startsWith('session-')) continue
      const f = path.join(dir, e, 'session.v4.jsonl.zstd')
      if (!existsSync(f)) continue
      try { const s = readSession(f); if (!s.requests || s.last < since) continue; s.id = e.replace('session-', ''); sessions.push(s) } catch { /* skip damaged */ }
    }
  }
  const classified = classify(sessions, afterMs)
  const report = renderReport(classified, { afterIso })
  if (flag('json')) {
    console.log(JSON.stringify({ afterIso, before: metrics(classified.before), after: metrics(classified.after), mixed: classified.mixed.length }, null, 2))
    return
  }
  console.log(report.join('\n'))
  const rootDir = opt('root', process.env.DSH_WORKSPACE || process.cwd())
  let settings = { localAiEnabled: true, localAiExplain: false }
  try { const j = JSON.parse(readFileSync(path.join(rootDir, 'var', 'token-tweaks.json'), 'utf8')); if (typeof j.localAiEnabled === 'boolean') settings.localAiEnabled = j.localAiEnabled; if (typeof j.localAiExplain === 'boolean') settings.localAiExplain = j.localAiExplain } catch { /* default off */ }
  const wantAi = flag('local-ai') || (settings.localAiEnabled && settings.localAiExplain)
  if (wantAi) {
    // Необязательный черновик: таймаут 30 с; при любой ошибке детерминированный отчёт выше уже напечатан.
    try {
      const { askOllama } = await import('./local-ai.mjs')
      const answer = await askOllama(report.join('\n'), { timeoutMs: AI_TIMEOUT_MS, numPredict: AI_NUM_PREDICT, system: 'Ты — краткий помощник. По цифрам A/B напиши 2 предложения по-русски, без выдумок.' })
      if (answer) console.log('\nЧерновик локальной ИИ (необязательно):\n' + answer)
    } catch (e) {
      console.log('\nЛокальная ИИ недоступна/не успела — отчёт детерминированный, работа не остановлена: ' + String(e.message || e))
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) await main()
