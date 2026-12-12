#!/usr/bin/env node
/**
 * @file scripts/circle-metric.mjs
 * @role Метрика «круга»: закрыто против открыто и доля повторов инцидентов за окно.
 * @usage node scripts/circle-metric.mjs [--days 7] [--strict] [--json] [--quiet]
 * @invariants Только читает бэклог и журнал Спирали; ничего не пишет.
 *             Без --strict код всегда 0: это совет, а не гейт.
 * @exports measure, verdict, countLines
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BACKLOG = join('docs', 'backlog.md')
const INCIDENTS = join('docs', 'spiral', 'incidents')
/** Порог «круг» по повторам: больше — виток тратится на переделки. */
const REPEAT_LIMIT = 0.4

/** Строка бэклога с датой внутри окна: `- [x] P2. 2026-12-12: …`. */
export function countLines(text, since) {
  const closed = []
  const open = []
  for (const line of text.split(/\r?\n/)) {
    const mark = /^\s*[-*]\s*(?:\*\*)?\[( |x)\]/i.exec(line)
    if (!mark) continue
    const date = /(\d{4}-\d{2}-\d{2})/.exec(line)
    const day = date ? date[1] : ''
    if (day && day < since) continue
    if (!day) continue
    ;(mark[1].toLowerCase() === 'x' ? closed : open).push({ day, line: line.trim().slice(0, 90) })
  }
  return { closed, open }
}

/** Замер: сколько закрыто и открыто за окно и что с повторами инцидентов. */
export function measure({ backlog, incidents, days = 7, now = new Date() } = {}) {
  const since = new Date(now.getTime() - days * 864e5).toISOString().slice(0, 10)
  const { closed, open } = countLines(backlog || '', since)
  const recent = (incidents || []).filter((item) => String(item.at || '').slice(0, 10) >= since)
  const repeats = recent.filter((item) => item.repeat_of)
  const classes = {}
  for (const item of repeats) {
    const key = item.class || '?'
    classes[key] = (classes[key] || 0) + 1
  }
  return {
    since,
    days,
    closed: closed.length,
    open: open.length,
    incidents: recent.length,
    repeats: repeats.length,
    repeatShare: recent.length ? Math.round((repeats.length / recent.length) * 100) / 100 : 0,
    classes,
    sample: { closed: closed.slice(-3), open: open.slice(-5) },
  }
}

/** Вердикт: «круг» — открыто не меньше закрытого или повторов слишком много. */
export function verdict(result) {
  const reasons = []
  if (result.open >= result.closed) reasons.push(`открыто ${result.open} ≥ закрыто ${result.closed}`)
  if (result.repeatShare >= REPEAT_LIMIT) reasons.push(`повторов ${Math.round(result.repeatShare * 100)} % от инцидентов`)
  return { circle: reasons.length > 0, reasons }
}

/** Все инциденты журнала (все месяцы), построчно. */
export function readIncidents(root = ROOT) {
  let names = []
  try { names = readdirSync(join(root, INCIDENTS)).filter((name) => name.endsWith('.jsonl')).sort() } catch { return [] }
  const items = []
  for (const name of names) {
    for (const line of readFileSync(join(root, INCIDENTS, name), 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue
      try { items.push(JSON.parse(line)) } catch { /* битая строка — пропускаем, её найдёт свой тест */ }
    }
  }
  return items
}

function main() {
  const args = process.argv.slice(2)
  const value = (name, fallback) => {
    const i = args.indexOf(name)
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback
  }
  const days = Number(value('--days', 7))
  if (!Number.isFinite(days) || days <= 0) {
    console.error('ошибка: --days — положительное число дней')
    return 2
  }
  const quiet = args.includes('--quiet')
  const json = args.includes('--json')
  const strict = args.includes('--strict')
  const backlog = readFileSync(join(ROOT, BACKLOG), 'utf8')
  const result = measure({ backlog, incidents: readIncidents(), days })
  const decision = verdict(result)
  if (json) {
    console.log(JSON.stringify({ ...result, ...decision }, null, 2))
    return strict && decision.circle ? 1 : 0
  }
  if (!quiet) {
    console.log(`окно ${result.days} дн. с ${result.since}: закрыто ${result.closed}, открыто ${result.open}`)
    console.log(`инцидентов ${result.incidents}, повторов ${result.repeats} (${Math.round(result.repeatShare * 100)} %)` +
      (Object.keys(result.classes).length ? ' — по классам: ' + Object.entries(result.classes).map(([k, v]) => `${k} ${v}`).join(', ') : ''))
  }
  if (decision.circle) {
    console.log('вердикт: круг — ' + decision.reasons.join('; '))
    console.log('по решению 0021 следующий виток — только гейты, без новой функциональности')
    return strict ? 1 : 0
  }
  if (!quiet) console.log('вердикт: не круг — закрыто больше, чем открыто, повторов в норме')
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
