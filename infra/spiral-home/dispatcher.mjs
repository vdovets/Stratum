/**
 * @file infra/spiral-home/dispatcher.mjs
 * @role Read-only «диспетчерская» для Spiral UI: квоты WIP, реестр работ
 *       (очередь session-dispatcher --advice), вопросы владельцу и очередь статей «Редакции».
 * @exports dispatcherData, shapeDispatcher, readQuestions, readEditorialQueue, readLatestReport, questionState
 * @invariants Ничего не пишет; команда фиксированная, путь из запроса не принимается.
 */
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const DAY_MS = 86400000
const EDITORIAL_PATH = 'journal/topics-backlog.md'
const REPORT_RE = /session-inventory/i

/** Квоты WIP (совпадают с LIMITS в scripts/session-dispatcher.mjs). */
export const LIMITS = { openPrs: 2, activeClaims: 3, openQuestions: 5 }

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}
function readSafe(fn, fallback, errors, name) {
  try { return fn() } catch (error) { errors.push(name + ': ' + (error && error.message ? error.message : error)); return fallback }
}
export function questionState(question, now = Date.now()) {
  if (!question) return 'answered'
  if (question.status === 'answered' || question.status === 'closed') return 'answered'
  const ttl = Number(question.ttlDays ?? 3)
  const created = Date.parse(question.createdAt || '')
  if (Number.isFinite(created) && now > created + ttl * DAY_MS) return 'expired'
  return 'open'
}

/** Вопросы владельцу из .cache/dispatcher/questions.json (открытые и просроченные). */
export function readQuestions(root, now = Date.now()) {
  const file = join(root, '.cache', 'dispatcher', 'questions.json')
  if (!existsSync(file)) return []
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) } catch (error) { throw new Error('questions.json: ' + (error && error.message ? error.message : error)) }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : [])
  return list
    .filter((q) => q && questionState(q, now) !== 'answered')
    .map((q) => ({
      id: String(q.id || ''),
      text: String(q.text || ''),
      card: String(q.card || ''),
      status: questionState(q, now),
      ttlDays: Number(q.ttlDays ?? 3),
      createdAt: q.createdAt || '',
    }))
}

/** Очередь редакционных статей из journal/topics-backlog.md (только чтение). */
export function readEditorialQueue(root) {
  const path = join(root, EDITORIAL_PATH)
  if (!existsSync(path)) return { present: false, title: 'Редакция', path: EDITORIAL_PATH, items: [], total: 0, queued: 0, published: 0, note: 'Файл очереди статей не найден.' }
  let text = ''
  try { text = readFileSync(path, 'utf8') } catch (error) { throw new Error('editorial: ' + (error && error.message ? error.message : error)) }
  const clean = (value) => String(value || '').replace(/\*\*/g, '').replace(/`/g, '')
  const items = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue
    const raw = line.split('|')
    if (raw[0] === '') raw.shift()
    if (raw.length && raw[raw.length - 1].trim() === '') raw.pop()
    const cells = raw.map((cell) => cell.trim())
    if (cells.length < 5 || !/^\d+$/.test(cells[0])) continue
    const [id, title, about, sources, status] = cells
    const queue = !/^опубликовано/i.test(status)
    items.push({ id: Number(id), title: clean(title), about: clean(about), sources: clean(sources), status: clean(status), queue })
  }
  items.sort((a, b) => Number(b.queue) - Number(a.queue) || b.id - a.id)
  const queued = items.filter((item) => item.queue).length
  return {
    present: true,
    title: 'Редакция',
    path: EDITORIAL_PATH,
    total: items.length,
    queued,
    published: items.length - queued,
    items,
  }
}

/** Последний отчёт инвентаризации в docs/reports (метаданные, без чтения текста). */
export function readLatestReport(root) {
  const dir = join(root, 'docs', 'reports')
  if (!existsSync(dir)) return { present: false }
  let names
  try { names = readdirSync(dir).filter((name) => name.endsWith('.md') && REPORT_RE.test(name)) } catch (error) { throw new Error('reports: ' + (error && error.message ? error.message : error)) }
  let best = null
  for (const name of names) {
    try {
      const stat = statSync(join(dir, name))
      if (!best || stat.mtimeMs > best.mtimeMs || (stat.mtimeMs === best.mtimeMs && name > best.name)) best = { name, mtimeMs: stat.mtimeMs }
    } catch { /* пропускаем */ }
  }
  if (!best) return { present: false }
  return {
    present: true,
    path: join('docs', 'reports', best.name),
    updatedAt: new Date(best.mtimeMs).toISOString(),
  }
}

/** Компактный ответ для кнопки «Диспетчерская»: квоты + реестр работ + вопросы + очередь «Редакции». */
export function shapeDispatcher({
  inventory = null, advice = null, questions = [], editorial = null, report = null, now = Date.now(), errors = [], limit = 30,
} = {}) {
  const summary = (inventory && inventory.summary) || {}
  const rows = inventory && Array.isArray(inventory.rows) ? inventory.rows : []
  const queue = advice && Array.isArray(advice.queue) ? advice.queue : []
  const byState = summary.byState || {}
  const withoutDebts = rows.filter((row) => !row.cardMissing && row.state !== 'archived' && row.debts && !row.debts.present).length
  const byFile = new Map(rows.map((row) => [row.file, row]))
  const works = queue.slice(0, limit).map((item, index) => {
    const row = byFile.get(item.file) || {}
    const file = item.file || ''
    return {
      rank: Number.isFinite(item.rank) ? item.rank : index + 1,
      kind: item.kind || 'active',
      title: row.topic || item.topic || (file ? file.replace(/^docs\/sessions\//, '') : 'PR без карточки'),
      file,
      branch: row.branch || '',
      lastTouched: item.lastTouched || row.lastTouched || '',
      reason: item.reason || '',
      pr: row.prInfo ? '#' + row.prInfo.number : (row.pr || ''),
      state: row.state || '',
    }
  })
  const openQuestions = questions.filter((q) => questionState(q, now) !== 'answered')
  return {
    ok: errors.length === 0,
    generatedAt: new Date(now).toISOString(),
    source: 'session-dispatcher --inventory/--advice',
    limits: LIMITS,
    quotas: {
      openPrs: Number(summary.openPrs) || 0,
      claims: Number(summary.claims) || 0,
      openQuestions: Number(summary.openQuestions) || 0,
      expiredQuestions: Number(summary.expiredQuestions) || 0,
      cards: Number(summary.cards) || 0,
      byState: {
        archived: Number(byState.archived) || 0,
        active: Number(byState.active) || 0,
        ready: Number(byState.ready) || 0,
        parked: Number(byState.parked) || 0,
      },
      withoutDebts,
      debtsOpen: Number(summary.debtsOpen) || 0,
      ledgerOpen: Number(summary.ledgerOpen) || 0,
      worktreeCards: rows.filter((row) => !row.cardMissing && row.worktreeExists).length,
    },
    works,
    worksTotal: queue.length,
    questions: openQuestions.slice(0, 10),
    editorial: editorial || { present: false, title: 'Редакция', path: EDITORIAL_PATH, items: [], total: 0, queued: 0, published: 0 },
    report: report || { present: false },
    errors,
  }
}

/**
 * Снимок диспетчерской: два вызова детерминированного скрипта (0 токенов ИИ).
 * run подменяется в тестах; при ошибке возвращаются ошибки, а не выдуманные нули.
 */
export async function dispatcherData({
  root, now = Date.now(), run = execFileAsync, editorial = null, report = null, limit = 30,
} = {}) {
  const errors = []
  let inventory = null
  let advice = null
  const script = join(root, 'scripts', 'session-dispatcher.mjs')
  if (!existsSync(script)) {
    errors.push('нет scripts/session-dispatcher.mjs')
  } else {
    const options = { cwd: root, maxBuffer: 16 * 1024 * 1024, timeout: 30000 }
    try {
      const [inv, adv] = await Promise.all([
        run(process.execPath, [script, '--inventory', '--json'], options),
        run(process.execPath, [script, '--advice', '--json'], options),
      ])
      inventory = JSON.parse(String(inv.stdout || ''))
      advice = JSON.parse(String(adv.stdout || ''))
    } catch (error) {
      errors.push(String(error && error.message ? error.message : error))
    }
  }
  return shapeDispatcher({
    inventory,
    advice,
    questions: readSafe(() => readQuestions(root, now), [], errors, 'questions'),
    editorial: editorial || readSafe(() => readEditorialQueue(root), { present: false, title: 'Редакция', path: EDITORIAL_PATH, items: [], total: 0, queued: 0, published: 0 }, errors, 'editorial'),
    report: report || readSafe(() => readLatestReport(root), { present: false }, errors, 'report'),
    now,
    errors,
    limit,
  })
}
