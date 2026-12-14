// spiral-events — шина событий Спирали: append-only журнал фактов.
//
// Зачем: у сессии есть цель, план, стражи, заявки и выкладки, но между ними нет
// общей памяти. Каждый пишет своё и читает своё. Журнал делает факты видимыми
// всем: кто стартовал, что трогал, что нашёл страж, где пересеклись заявки и
// что выложено. Из одного файла считаются панель портала и preflight.
//
// Где живёт: `<общий корень>/.cache/spiral/events.jsonl` — общий том, вне git
// (как `.cache/session-claims` и `.cache/host-status.json`). Общий корень
// находится по `git rev-parse --git-common-dir`, поэтому событие из worktree
// попадает в тот же журнал, что и из сборочного дерева.
//
// Формат строки: один JSON на строку, поля `v, ts, type, module, session, data`.
// Контракт и примеры — `docs/spiral/events.md`.
//
// Безопасность: значения в `data` — факты репозитория (пути, темы, числа), не
// секреты. Ключи вида token/password/secret/key/cookie запрещены: ошибка записи
// лучше утечки. Размер строки ограничен, длинные списки путей обрезаются.

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SCHEMA_VERSION = 1

/**
 * Контракт: тип события → модуль шины и обязательные поля `data`.
 * Новый тип появляется здесь и в `docs/spiral/events.md` одним PR.
 */
export const EVENT_TYPES = {
  'session.start': { module: 'session', required: ['topic', 'paths'] },
  'diff.touched': { module: 'diff', required: ['branch', 'files', 'count'] },
  'guard.finding': { module: 'guards', required: ['guard', 'findings', 'p1'] },
  'claim.overlap': { module: 'claims', required: ['stage', 'paths'] },
  'deploy.ok': { module: 'deploy', required: ['target', 'version', 'commit'] },
  'norma.scan': { module: 'norma', required: ['findings', 'p1', 'norms'] },
  'norma.finding': { module: 'norma', required: ['id', 'kind', 'severity', 'object'] },
  'norma.cut': { module: 'norma', required: ['batch', 'ids', 'restored_from', 'commit'] },
  'note.sent': { module: 'sessions', required: ['id', 'to'] },
  'note.read': { module: 'sessions', required: ['id', 'by'] },
}

const GUARDS = new Set(['logic', 'navigator', 'methodist'])
const STAGES = new Set(['claim', 'check', 'pr'])
const TARGETS = new Set(['tgbridge', 'portal'])
const SECRET_KEY = /^(token|secret|password|passwd|key|cookie|authorization|bearer|api[_-]?key|private[_-]?key)$/i
const SECRET_VALUE = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]+PRIVATE KEY-----|Bearer\s+[A-Za-z0-9._-]{20,})/
const MAX_LINE_BYTES = 16384
const MAX_LIST = 500

/**
 * Общий корень репозитория: из worktree — сборочное дерево, не сам worktree.
 * `SPIRAL_EVENTS_ROOT` — осознанный override (тесты, нестандартный запуск).
 */
export function repoRoot() {
  if (process.env.SPIRAL_EVENTS_ROOT) return resolve(process.env.SPIRAL_EVENTS_ROOT)
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (common) return resolve(dirname(common))
  } catch {
    // Не git: остаётся путь самого модуля — для тестов и одиночных вызовов.
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
}

/** Каталог состояния: `var/spiral` (постоянный, вне git). */
export function eventsDir(root = repoRoot()) {
  return join(root, 'var', 'spiral')
}

/** Файл журнала: `var/spiral/events.jsonl`. */
export function eventsPath(root = repoRoot()) {
  return join(eventsDir(root), 'events.jsonl')
}

/** Старый путь до 1.28.0: читаем и переносим один раз. */
export function legacyEventsPath(root = repoRoot()) {
  return join(root, '.cache', 'spiral', 'events.jsonl')
}

/**
 * Один раз переносит старый журнал из `.cache/spiral` в `var/spiral`.
 * Возвращает true, если копирование случилось.
 */
export function migrateState(root = repoRoot()) {
  const target = eventsPath(root)
  if (existsSync(target)) return false
  const legacy = legacyEventsPath(root)
  if (!existsSync(legacy)) return false
  mkdirSync(eventsDir(root), { recursive: true })
  copyFileSync(legacy, target)
  return true
}

/** Время в миллисекундах из Date, числа или ISO-строки; NaN — если не разобрать. */
function toTime(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  if (typeof value === 'string') return Date.parse(value)
  return NaN
}

function assertNoSecrets(value, path = 'data') {
  if (typeof value === 'string') {
    if (SECRET_VALUE.test(value)) throw new Error(`секрет в значении ${path} — в журнал только факты`)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSecrets(item, `${path}[${index}]`))
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) throw new Error(`секретное поле ${path}.${key} — в журнал только факты`)
    assertNoSecrets(item, `${path}.${key}`)
  }
}

function trimList(data, key) {
  if (!Array.isArray(data[key]) || data[key].length <= MAX_LIST) return
  data[key] = data[key].slice(0, MAX_LIST)
  data.truncated = true
}

/**
 * Уложить строку в 16 КБ: списки режутся вдвое, пока событие не влезет.
 * Иначе длинный дифф молча терялся бы в gh-pr, а панель показывала «нет событий».
 */
function fitLine(record) {
  let line = JSON.stringify(record)
  while (Buffer.byteLength(line) > MAX_LINE_BYTES) {
    let changed = false
    for (const key of ['files', 'paths']) {
      const list = record.data[key]
      if (!Array.isArray(list) || list.length <= 1) continue
      record.data[key] = list.slice(0, Math.max(1, Math.ceil(list.length / 2)))
      record.data.truncated = true
      changed = true
    }
    if (!changed) break
    line = JSON.stringify(record)
  }
  return line
}

function validateData(type, data) {
  if (type === 'session.start') {
    if (typeof data.topic !== 'string' || !data.topic.trim()) throw new Error('session.start: пустая тема')
    if (!Array.isArray(data.paths) || !data.paths.length) throw new Error('session.start: пустой paths')
  }
  if (type === 'diff.touched') {
    if (typeof data.branch !== 'string' || !data.branch.trim()) throw new Error('diff.touched: пустая branch')
    if (!Array.isArray(data.files)) throw new Error('diff.touched: files должен быть массивом')
    if (!Number.isInteger(data.count) || data.count < data.files.length) {
      throw new Error('diff.touched: count — целое число файлов, не меньше files.length')
    }
  }
  if (type === 'guard.finding') {
    if (!GUARDS.has(data.guard)) throw new Error('guard.finding: guard = logic | navigator | methodist')
    if (!Number.isInteger(data.findings) || data.findings < 0) throw new Error('guard.finding: findings — целое ≥ 0')
    if (!Number.isInteger(data.p1) || data.p1 < 0) throw new Error('guard.finding: p1 — целое ≥ 0')
  }
  if (type === 'claim.overlap') {
    if (!STAGES.has(data.stage)) throw new Error('claim.overlap: stage = claim | check | pr')
    if (!Array.isArray(data.paths) || !data.paths.length) throw new Error('claim.overlap: пустой paths')
  }
  if (type === 'deploy.ok') {
    if (!TARGETS.has(data.target)) throw new Error('deploy.ok: target = tgbridge | portal')
    if (typeof data.version !== 'string' || !data.version.trim()) throw new Error('deploy.ok: пустая version')
    if (typeof data.commit !== 'string' || !data.commit.trim()) throw new Error('deploy.ok: пустой commit')
  }
  if (type === 'note.sent') {
    if (typeof data.id !== 'string' || !data.id.trim()) throw new Error('note.sent: пустой id')
    if (typeof data.to !== 'string' || !data.to.trim()) throw new Error('note.sent: пустой to')
  }
  if (type === 'note.read') {
    if (typeof data.id !== 'string' || !data.id.trim()) throw new Error('note.read: пустой id')
    if (typeof data.by !== 'string' || !data.by.trim()) throw new Error('note.read: пустой by')
  }
}

/**
 * Дописать событие в журнал. Возвращает запись, которую записал.
 *
 * @param {object} options
 * @param {string} options.type — один из EVENT_TYPES
 * @param {object} [options.data] — факты события (без секретов)
 * @param {string} [options.session] — id сессии; по умолчанию DSH_SESSION_ID
 * @param {string} [options.root] — корень с `.cache/spiral` (тесты)
 * @param {Date|number|string} [options.now] — время события (тесты)
 */
export function emit({ type, data = {}, session = '', root = repoRoot(), now = new Date() } = {}) {
  const spec = EVENT_TYPES[type]
  if (!spec) throw new Error('неизвестный тип события: ' + type)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('data должен быть объектом')

  const record = {
    schema_version: SCHEMA_VERSION,
    ts: new Date(now).toISOString(),
    type,
    module: spec.module,
    session: String(session || process.env.DSH_SESSION_ID || 'pid-' + process.pid).slice(0, 200),
    data: { ...data },
  }
  for (const key of spec.required) {
    if (record.data[key] === undefined || record.data[key] === null || record.data[key] === '') {
      throw new Error(`у события ${type} нет поля data.${key}`)
    }
  }
  validateData(type, record.data)
  trimList(record.data, 'paths')
  trimList(record.data, 'files')
  assertNoSecrets(record.data)
  assertNoSecrets(record.session, 'session')

  const line = fitLine(record)
  if (Buffer.byteLength(line) > MAX_LINE_BYTES) {
    throw new Error(`событие ${type} больше ${MAX_LINE_BYTES} байт — сократите список путей`)
  }
  migrateState(root)
  mkdirSync(eventsDir(root), { recursive: true })
  // O_APPEND: несколько сессий дописывают строки, не переписывая чужие.
  appendFileSync(eventsPath(root), line + '\n', { encoding: 'utf8', mode: 0o644 })
  return record
}

/**
 * Прочитать журнал, новые сверху. Битые строки пропускаются: журнал — факты,
 * а не повод падать панели или preflight.
 *
 * @param {object} [options]
 * @param {string} [options.root]
 * @param {number} [options.limit] — 0 или меньше = все
 * @param {string} [options.type]
 * @param {string} [options.module]
 * @param {Date|number|string|null} [options.since]
 * @param {'asc'|'desc'} [options.order]
 */
export function read({ root = repoRoot(), limit = 0, type = '', module = '', since = null, order = 'desc' } = {}) {
  try { migrateState(root) } catch { /* чтение не должно падать из-за миграции */ }
  let raw = ''
  try {
    raw = readFileSync(eventsPath(root), 'utf8')
  } catch {
    return []
  }
  const sinceMs = since === null || since === undefined ? null : toTime(since)
  const rows = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (!row || typeof row !== 'object' || typeof row.type !== 'string' || typeof row.ts !== 'string') continue
    if (type && row.type !== type) continue
    if (module && row.module !== module) continue
    const ms = toTime(row.ts)
    if (sinceMs !== null && !(ms >= sinceMs)) continue
    rows.push(row)
  }
  rows.sort((a, b) => (toTime(b.ts) || 0) - (toTime(a.ts) || 0))
  const sliced = limit > 0 ? rows.slice(0, limit) : rows
  return order === 'asc' ? sliced.reverse() : sliced
}

/**
 * Сводка для preflight и CLI: сколько событий за окно, по модулям и типам.
 * @param {object} [options]
 * @param {string} [options.root]
 * @param {Date|number|string} [options.since] — по умолчанию сутки назад
 */
export function stats({ root = repoRoot(), since = Date.now() - 24 * 60 * 60 * 1000 } = {}) {
  const rows = read({ root })
  const sinceMs = toTime(since)
  const hits = rows.filter((row) => toTime(row.ts) >= sinceMs)
  const byModule = {}
  const byType = {}
  for (const row of hits) {
    byModule[row.module] = (byModule[row.module] || 0) + 1
    byType[row.type] = (byType[row.type] || 0) + 1
  }
  return {
    total: rows.length,
    since: Number.isFinite(sinceMs) ? new Date(sinceMs).toISOString() : '',
    hits: hits.length,
    byModule,
    byType,
    last: rows[0] || null,
  }
}

/** Человеческая строка о событии — для CLI и отчётов, без внутренних полей. */
export function summarize(row) {
  if (!row || typeof row !== 'object') return ''
  const data = row.data || {}
  switch (row.type) {
    case 'session.start':
      return String(data.topic || '')
    case 'diff.touched':
      return `${data.count ?? '?'} файлов · ${data.branch || ''}`
    case 'guard.finding':
      return `${data.guard || '?'}: находок ${data.findings ?? '?'}, P1 ${data.p1 ?? '?'}`
    case 'claim.overlap':
      return `${data.stage || '?'}: ${data.heldTopic || data.heldBy || ''}`
    case 'deploy.ok':
      return `${data.target || '?'} ${data.version || '?'} · ${data.commit || '?'}`
    default:
      return ''
  }
}
