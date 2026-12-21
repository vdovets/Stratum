#!/usr/bin/env node
/**
 * @file scripts/cache-health.mjs
 * @role Здоровье prefix-кэша по usage (token-report --json): доля кэш-чтения,
 *       оценка попаданий, предупреждения перед сменой префикса и правило
 *       «один эксперимент за раз». Без сети/модели/секретов; снимок — var/cache-health.json.
 * @usage node scripts/cache-health.mjs [--days 7] [--json] [--write]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

export const PREFIX_WARNINGS = [
  'Набор инструментов / пресет / MCP-шлюз: меняется системный префикс — prefix-кэш сбрасывается; пресет применяется только к новой сессии.',
  'Системный промпт, AGENTS.md, каталог/текст скиллов: правка префикса ломает кэш; замер до/после и откат.',
  'GenUI-тир (mini/standard/plus) и сжатие контекста: меняют префикс/вход; один эксперимент за раз.',
  'Правило: один эксперимент за раз; не менять инструменты/правила посреди сессии; после смены — замер и откат при регрессе.',
]

export function buildCacheHealth(report, { days = 7, source = 'scripts/token-report.mjs --json' } = {}) {
  const t = report?.totals || {}
  const input = Number(t.input) || 0
  const cacheRead = Number(t.cacheRead) || 0
  const cacheWrite = Number(t.cacheWrite) || 0
  const output = Number(t.output) || 0
  const requests = Number(t.requests) || 0
  const prompt = input + cacheRead + cacheWrite
  const pct = (part, total) => (total > 0 ? Number(((part / total) * 100).toFixed(1)) : null)
  const hitBase = cacheRead + input
  return {
    schema: 'cache-health/1',
    checkedAt: new Date().toISOString(),
    windowDays: days,
    source,
    hasData: requests > 0 && prompt > 0,
    requests,
    sessions: Number(t.sessions) || 0,
    promptTokens: prompt,
    input,
    cacheRead,
    cacheWrite,
    output,
    cacheReadSharePct: pct(cacheRead, prompt),
    inputSharePct: pct(input, prompt),
    cacheWriteSharePct: pct(cacheWrite, prompt),
    hitPct: pct(cacheRead, hitBase),
    formulas: {
      cacheReadSharePct: 'cacheRead / (input + cacheRead + cacheWrite) × 100 — доля кэш-чтения в промпте',
      hitPct: 'cacheRead / (cacheRead + input) × 100 — оценка попаданий по usage, не API hit-rate; cacheWrite — промахи/запись',
    },
    prefixWarnings: PREFIX_WARNINGS,
    rules: ['Кэш — это префикс у провайдера, не наш файл.', 'Один эксперимент за раз: замер до/после и откат.', 'Новый тиммейт/субагент — полный вход; локальные эмбеддинги — не скидка.'],
    note: requests > 0 ? 'оценка по usage из журналов; не путать с hit-rate API провайдера' : 'нет данных usage за период — честно пусто',
  }
}

function parseArgs(argv) {
  const out = { days: 7, json: false, write: false, help: false, error: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--days') out.days = Number(argv[++i]) || 7
    else if (a === '--json') out.json = true
    else if (a === '--write') out.write = true
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/cache-health.mjs [--days 7] [--json] [--write]')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'token-report.mjs'), '--days', String(opts.days), '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (res.status !== 0) { console.error('token-report --json: ' + String(res.stderr || res.stdout || 'код ' + res.status).slice(0, 300)); return 1 }
  let report
  try { report = JSON.parse(res.stdout) } catch { console.error('token-report --json: не JSON'); return 1 }
  const health = buildCacheHealth(report, { days: opts.days })
  if (opts.write) {
    const file = join(ROOT, 'var', 'cache-health.json')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ ...health, reportGeneratedAt: report.generatedAt || null }, null, 2) + '\n')
  }
  if (opts.json) console.log(JSON.stringify(health, null, 2))
  else {
    console.log(`Кэш-здоровье за ${health.windowDays} дн. (${health.requests} запросов): доля кэш-чтения ${health.cacheReadSharePct ?? '—'}%, оценка попаданий ${health.hitPct ?? '—'}% (input ${health.inputSharePct ?? '—'}%, write ${health.cacheWriteSharePct ?? '—'}%); ${health.note}`)
    for (const w of health.prefixWarnings) console.log('  ! ' + w)
  }
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
