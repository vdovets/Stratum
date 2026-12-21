#!/usr/bin/env node
/**
 * @file scripts/deferred-report.mjs
 * @role Замер эксперимента E6.15 (deferred loading для DeepSeek Flash) по журналам сессий DSH:
 *       только чтение и математика, 0 ИИ. Показывает первую схему (инструменты/токены),
 *       вызовы tool_search, tool-addition/-removal и порог выгоды (>10k токенов или 10+ инструментов).
 * @usage node scripts/deferred-report.mjs [--sessions-dir DIR] [--limit 300] [--days 0] [--json]
 *        [--threshold-tokens 10000] [--threshold-tools 10]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export const DEFAULT_THRESHOLD_TOKENS = 10000
export const DEFAULT_THRESHOLD_TOOLS = 10
const FLASH = { provider: 'deepseek-official', model: 'deepseek-flash' }

function schemaTokens(tools) {
  return Math.round(JSON.stringify(tools || []).length / 4)
}

/** Разбирает распакованный JSONL журнал одной сессии; содержимое сообщений не сохраняет. */
export function parseJournalText(text) {
  const row = {
    provider: '', model: '', firstTools: 0, firstTokens: 0, lastTools: 0, lastTokens: 0,
    searches: 0, additions: 0, removals: 0, addedNames: new Set(),
  }
  let firstHeader = null
  let lastHeader = null
  for (const line of String(text || '').split('\n')) {
    if (!line) continue
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (event.type === 'request/header' && event.data?.header) {
      if (!firstHeader) firstHeader = event.data.header
      lastHeader = event.data.header
      if (!row.provider) {
        row.provider = String(event.data.header.config?.provider || '')
        row.model = String(event.data.header.config?.model || '')
      }
    } else if (event.type === 'tool/call' && event.data?.name === 'tool_search') {
      row.searches += 1
    } else if (event.type === 'developer/message') {
      const content = event.data?.message?.content || []
      for (const block of content) {
        if (block.type === 'tool-addition') { row.additions += 1; if (block.toolName) row.addedNames.add(String(block.toolName)) }
        else if (block.type === 'tool-removal') row.removals += 1
      }
    }
  }
  row.firstTools = (firstHeader?.tools || []).length
  row.firstTokens = schemaTokens(firstHeader?.tools)
  row.lastTools = (lastHeader?.tools || []).length
  row.lastTokens = schemaTokens(lastHeader?.tools)
  row.addedNames = [...row.addedNames]
  return row
}

export function isFlashRow(row) {
  return row.provider === FLASH.provider && row.model === FLASH.model
}

function avg(list, key) {
  return list.length ? Math.round(list.reduce((n, row) => n + (Number(row[key]) || 0), 0) / list.length) : 0
}
function sum(list, key) {
  return list.reduce((n, row) => n + (Number(row[key]) || 0), 0)
}

/** Сводит строки сессий в отчёт; порог — первая схема >thresholdTokens или >=thresholdTools. */
export function summarize(rows, { thresholdTokens = DEFAULT_THRESHOLD_TOKENS, thresholdTools = DEFAULT_THRESHOLD_TOOLS } = {}) {
  const flash = rows.filter(isFlashRow)
  const other = rows.filter((row) => row.model && !isFlashRow(row))
  const counts = (list) => ({
    sessions: list.length,
    avgFirstTools: avg(list, 'firstTools'),
    avgFirstTokens: avg(list, 'firstTokens'),
    minFirstTools: list.length ? Math.min(...list.map((row) => row.firstTools)) : 0,
    maxFirstTools: list.length ? Math.max(...list.map((row) => row.firstTools)) : 0,
    toolSearchSessions: list.filter((row) => row.searches > 0).length,
    toolSearchCalls: sum(list, 'searches'),
    additionSessions: list.filter((row) => row.additions > 0).length,
    additions: sum(list, 'additions'),
    removals: sum(list, 'removals'),
    thresholdSessions: list.filter((row) => row.firstTokens > thresholdTokens || row.firstTools >= thresholdTools).length,
  })
  const byModel = {}
  for (const row of rows) {
    const key = row.model || '(unknown)'
    byModel[key] = (byModel[key] || 0) + 1
  }
  return {
    thresholdTokens, thresholdTools, total: rows.length, byModel,
    flash: counts(flash), other: counts(other),
  }
}

export function renderReport(summary) {
  const f = summary.flash
  const o = summary.other
  const lines = [
    'Отчёт deferred loading (DeepSeek Flash, только чтение журналов):',
    `выборка: сессий ${summary.total}; flash ${f.sessions}, другие ${o.sessions}; модели: ${Object.entries(summary.byModel).map(([k, v]) => `${k}=${v}`).join(', ') || '—'}`,
    `порог выгоды (первая схема >${summary.thresholdTokens} токенов или ≥${summary.thresholdTools} инструментов): flash ${f.thresholdSessions} из ${f.sessions}`,
    `flash первая шапка: в среднем ${f.avgFirstTools} инструментов / ~${f.avgFirstTokens} токенов (min ${f.minFirstTools}, max ${f.maxFirstTools})`,
    `flash tool_search: сессий ${f.toolSearchSessions}, вызовов ${f.toolSearchCalls}; tool-addition: сессий ${f.additionSessions}, добавлений ${f.additions}, удалений ${f.removals}`,
    `другие модели: сессий ${o.sessions}, первая шапка в среднем ${o.avgFirstTools} / ~${o.avgFirstTokens}; tool_search сессий ${o.toolSearchSessions} (плагин не действует), tool-addition сессий ${o.additionSessions}`,
  ]
  return lines
}

function parseArgs(argv) {
  const out = {
    sessionsDir: process.env.DSH_SESSIONS_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions'),
    limit: 300, days: 0, json: false,
    thresholdTokens: DEFAULT_THRESHOLD_TOKENS, thresholdTools: DEFAULT_THRESHOLD_TOOLS,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--sessions-dir') out.sessionsDir = argv[++i]
    else if (a === '--limit') out.limit = Number(argv[++i]) || out.limit
    else if (a === '--days') out.days = Number(argv[++i]) || 0
    else if (a === '--threshold-tokens') out.thresholdTokens = Number(argv[++i]) || out.thresholdTokens
    else if (a === '--threshold-tools') out.thresholdTools = Number(argv[++i]) || out.thresholdTools
    else if (a === '--help' || a === '-h') { console.log('использование: node scripts/deferred-report.mjs [--sessions-dir DIR] [--limit 300] [--days 0] [--json]'); process.exit(0) }
    else { console.error(`неизвестный аргумент: ${a}`); process.exit(2) }
  }
  return out
}

export function collectSessionFiles(root, { limit = 300, days = 0, now = Date.now() } = {}) {
  const files = []
  let workspaces = []
  try { workspaces = readdirSync(root) } catch { return files }
  for (const ws of workspaces) {
    const wsDir = join(root, ws)
    let st
    try { st = statSync(wsDir) } catch { continue }
    if (!st.isDirectory()) continue
    for (const session of readdirSync(wsDir)) {
      const file = join(wsDir, session, 'session.v4.jsonl.zstd')
      try {
        const fst = statSync(file)
        if (days > 0 && fst.mtimeMs < now - days * 864e5) continue
        files.push({ file, mtime: fst.mtimeMs })
      } catch { /* нет журнала */ }
    }
  }
  files.sort((a, b) => b.mtime - a.mtime)
  return files.slice(0, limit)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const files = collectSessionFiles(opts.sessionsDir, { limit: opts.limit, days: opts.days })
  if (!files.length) {
    console.error(`нет журналов сессий: ${opts.sessionsDir}`)
    process.exit(2)
  }
  const rows = []
  for (const { file } of files) {
    try {
      const row = parseJournalText(zstdDecompressSync(readFileSync(file)).toString('utf8'))
      if (row.model) rows.push(row)
    } catch { /* битый журнал пропускаем */ }
  }
  const summary = summarize(rows, { thresholdTokens: opts.thresholdTokens, thresholdTools: opts.thresholdTools })
  if (opts.json) console.log(JSON.stringify(summary, null, 2))
  else console.log(renderReport(summary).join('\n'))
}

const invokedDirectly = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (invokedDirectly) main()
