/**
 * @file scripts/lib/bypass-log.mjs
 * @role Журнал обходов гейтов: каждый обход — строка в `var/state/bypass.json`,
 *       чтобы «сколько раз мы прошли мимо» отвечала команда, а не память (0023).
 *       Инцидент S-2026-12-0096: обходы жили только в телах PR на GitHub,
 *       git-истории о них не знал, и счётчик показывал ноль.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const TYPES = new Set(['preflight', 'guards', 'portal', 'branch', 'acceptance', 'limit'])

/** Общий корень (главный чекаут): var/ живёт там, а не в дереве ветки. */
export function mainRoot() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return resolve(common, '..')
  } catch {
    return process.cwd()
  }
}

/** Путь журнала по умолчанию — от общего корня. */
export function defaultLogFile(root = mainRoot()) {
  return resolve(root, 'var', 'state', 'bypass.json')
}

/** Прочитать журнал; битый файл — пустой журнал, а не падение гейта. */
export function readLog(file) {
  if (!existsSync(file)) return { items: [] }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    const items = Array.isArray(parsed && parsed.items) ? parsed.items : []
    return { items: items.filter((item) => item && typeof item === 'object') }
  } catch {
    return { items: [] }
  }
}

/**
 * Дописать обход. Не бросает: журнал — наблюдаемость, а не условие PR.
 * @returns {{ok: boolean, items: Array}}
 */
export function appendBypass(file, entry = {}, now = new Date()) {
  const type = String(entry.type || '').trim()
  if (!TYPES.has(type)) return { ok: false, items: readLog(file).items }
  const reason = String(entry.reason || '').trim()
  if (reason.length < 8) return { ok: false, items: readLog(file).items }
  const log = readLog(file)
  // Один и тот же обход не считается дважды: --update зовёт ту же ветку проверки.
  const dup = log.items.some((item) => item.type === type && item.reason === reason &&
    item.branch === String(entry.branch || '') && Date.parse(item.at || '') > now.getTime() - 12 * 3600000)
  if (dup) return { ok: false, items: log.items }
  log.items.push({
    at: now.toISOString(),
    type,
    reason,
    branch: String(entry.branch || ''),
    pr: entry.pr ? Number(entry.pr) : null,
    session: String(entry.session || ''),
  })
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(log, null, 2) + '\n')
    return { ok: true, items: log.items }
  } catch {
    return { ok: false, items: log.items }
  }
}

/** Сводка за окно дней: по типам и всего. */
export function bypassSummary(items = [], { days = 7, now = new Date() } = {}) {
  const since = now.getTime() - days * 86400000
  const fresh = items.filter((item) => {
    const at = Date.parse(item.at || '')
    return Number.isFinite(at) ? at >= since : false
  })
  const byType = {}
  for (const item of fresh) byType[item.type] = (byType[item.type] || 0) + 1
  return { total: fresh.length, byType, days }
}

/** Одна строка для preflight: «обходов за 7 дней: N (guards 11, ...)». */
export function summaryLine(items = [], options = {}) {
  const { total, byType, days } = bypassSummary(items, options)
  if (!total) return `обходов гейтов за ${days} дней: нет`
  const parts = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([type, n]) => `${type} ${n}`)
  return `обходов гейтов за ${days} дней: ${total} (${parts.join(', ')})`
}

export const BYPASS_TYPES = ['preflight', 'guards', 'portal', 'branch', 'acceptance', 'limit']
