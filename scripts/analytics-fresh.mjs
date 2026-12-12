#!/usr/bin/env node
/**
 * @file scripts/analytics-fresh.mjs
 * @role Проверка, что снимок аналитики не протух: иначе страницы показывают старые числа как свежие.
 * @usage node scripts/analytics-fresh.mjs [--max-hours 48] [--file docs/portal/analytics.json]
 * @invariants Только читает снимок; ничего не пишет.
 *             Будущая дата и мусорный порог — отказ, а не «свежий снимок»:
 *             иначе снимок с generatedAt: 2099 живёт вечно, а «--max-hours abc» тихо = 48.
 * @exports isFresh, maxHoursFrom
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
/** Часы расхождения часов писателя снимка и проверяющего: больше — уже не оправдание. */
const SKEW_HOURS = 5 / 60

/** Порог в часах из аргументов: только положительное число, иначе текст ошибки.
 *  Раньше «Number(...) || 48» молча подменял мусор на 48 — проверка врала в мягкую сторону. */
export function maxHoursFrom(argv = [], fallback = 48) {
  const idx = argv.indexOf('--max-hours')
  if (idx < 0) return { hours: fallback }
  const raw = argv[idx + 1]
  const hours = Number(raw)
  if (raw === undefined || String(raw).trim() === '' || !Number.isFinite(hours) || hours <= 0) {
    return { error: '--max-hours: нужно положительное число часов, получено ' + JSON.stringify(raw === undefined ? null : raw) }
  }
  return { hours }
}
/** Свежий ли снимок: по полю generatedAt и текущему времени. */
export function isFresh(data, { now = new Date(), maxHours = 48 } = {}) {
  const stamp = data && data.generatedAt
  if (!stamp) return { fresh: false, reason: 'в снимке нет generatedAt' }
  const at = new Date(stamp)
  if (Number.isNaN(at.getTime())) return { fresh: false, reason: 'generatedAt не дата: ' + stamp }
  const hours = (now - at) / 36e5
  if (hours < -SKEW_HOURS) return { fresh: false, reason: 'generatedAt в будущем: ' + stamp }
  if (hours > maxHours) return { fresh: false, reason: 'снимок старше ' + maxHours + ' ч (снят ' + stamp + ')' }
  return { fresh: true, hours: Math.round(hours * 10) / 10 }
}

function main() {
  const arg = (name, fallback) => {
    const idx = process.argv.indexOf(name)
    return idx >= 0 ? process.argv[idx + 1] : fallback
  }
  const file = arg('--file', join(ROOT, 'docs', 'portal', 'analytics.json'))
  const limit = maxHoursFrom(process.argv.slice(2))
  if (limit.error) { console.error('ошибка: ' + limit.error); return 2 }
  const maxHours = limit.hours
  if (!existsSync(file)) { console.error('ошибка: нет снимка ' + file); return 1 }
  const result = isFresh(JSON.parse(readFileSync(file, 'utf8')), { maxHours })
  if (!result.fresh) { console.error('ошибка: снимок аналитики протух — ' + result.reason); console.error('починить: node scripts/analytics.mjs'); return 1 }
  console.log('снимок аналитики свежий: ' + result.hours + ' ч')
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
