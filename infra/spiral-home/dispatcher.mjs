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
import { sharedRoot } from '../../scripts/session-dispatcher.mjs'
import { openDebtLines } from '../../scripts/lib/duty-ledger.mjs'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const DAY_MS = 86400000
const EDITORIAL_PATH = 'journal/topics-backlog.md'
const LEDGER_PATH = 'inbox/duty/ledger.md'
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
  const file = join(sharedRoot(root), '.cache', 'dispatcher', 'questions.json')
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
      options: Array.isArray(q.options) ? q.options : [],
      recommend: String(q.recommend || q.recommendation || ''),
      session: String(q.session || ''),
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

/** Живые заявки сессий из .cache/session-claims (тот же TTL, что у session-claim). */
export function readClaims(root, now = Date.now()) {
  const dir = join(sharedRoot(root), '.cache', 'session-claims')
  let names
  try { names = readdirSync(dir).filter((name) => name.endsWith('.json')) } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw new Error('session-claims: ' + (error && error.message ? error.message : error))
  }
  const out = []
  for (const name of names) {
    let claim
    try { claim = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch (error) {
      throw new Error('session-claims/' + name + ': ' + (error && error.message ? error.message : error))
    }
    if (!claim || !Array.isArray(claim.paths)) throw new Error('session-claims/' + name + ': нет paths')
    const ttl = Number(claim.ttl) || 90
    const age = Math.max(0, now - Number(claim.ts || 0))
    if (age > ttl * 60000) continue
    out.push({
      id: name.replace(/\.json$/, ''),
      session: String(claim.session || ''),
      topic: String(claim.topic || ''),
      paths: claim.paths,
      ttl,
      ageMin: Math.round(age / 60000),
      remainingMin: Math.max(0, Math.round((ttl * 60000 - age) / 60000)),
    })
  }
  return out.sort((a, b) => a.ageMin - b.ageMin)
}

/** Состояние стража брошенных сессий из var/session-watchdog.json (scripts/session-watchdog.mjs). */
export function readWatchdog(root, now = Date.now()) {
  const file = join(root, 'var', 'session-watchdog.json')
  if (!existsSync(file)) return { present: false, note: 'запустите node scripts/session-watchdog.mjs' }
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) } catch (error) { throw new Error('session-watchdog.json: ' + (error && error.message ? error.message : error)) }
  const checkedAt = Date.parse(data.checkedAt || '')
  const stale = !Number.isFinite(checkedAt) || now - checkedAt > 3600000
  return {
    present: true,
    checkedAt: data.checkedAt || '',
    thresholdMin: Number(data.thresholdMin) || 0,
    total: Number(data.total) || 0,
    alerts: Array.isArray(data.alerts) ? data.alerts : [],
    stale,
    note: stale ? 'данные устарели — запустите node scripts/session-watchdog.mjs' : '',
  }
}
/** Простое объяснение долга: что это, почему важно и зачем строка в очереди. */
export function plainDebt(row) {
  const text = String(row && row.text || '').replace(/\s+/g, ' ').trim()
  const parts = text.split(/\s+—\s+/)
  const what = (parts.shift() || text).trim()
  const details = parts.join(' — ').trim()
  const priority = row && row.priority ? String(row.priority) : ''
  const importance = priority === 'P2'
    ? 'Важно: может мешать работе или проверкам; лучше закрыть в ближайшее время.'
    : priority === 'P3'
      ? 'Не срочно: улучшение или наблюдение; можно отложить.'
      : 'Приоритет не назначен: сначала решить, нужно ли это проекту.'
  return {
    what: what || 'описание не указано',
    details: details || 'Подробности — в полном тексте строки ledger.',
    importance,
    purpose: 'Чтобы проблема не потерялась и была видна в одном месте; источник — строка ' + (row && row.lineNo || '?') + ' в inbox/duty/ledger.md.',
  }
}

/** Открытые долги из append-only очереди inbox/duty/ledger.md (только чтение). */
export function readLedgerDebts(root) {
  const file = join(root, 'inbox', 'duty', 'ledger.md')
  if (!existsSync(file)) return { present: false, open: 0, items: [], source: LEDGER_PATH }
  const text = readFileSync(file, 'utf8')
  const items = openDebtLines(text).map((row) => ({
    line: row.lineNo,
    priority: row.priority || '',
    date: row.date || '',
    text: row.text,
    ...plainDebt(row),
  }))
  return { present: true, open: items.length, items, source: LEDGER_PATH }
}

/** Компактный ответ для кнопки «Диспетчерская»: квоты + реестр работ + вопросы + очередь «Редакции» + долги. */
export function shapeDispatcher({
  inventory = null, advice = null, claims = null, questions = [], editorial = null, report = null, watchdog = null, ledger = null, now = Date.now(), errors = [], limit = 30,
} = {}) {
  const summary = (inventory && inventory.summary) || {}
  const rows = inventory && Array.isArray(inventory.rows) ? inventory.rows : []
  const queue = advice && Array.isArray(advice.queue) ? advice.queue : []
  const claimList = Array.isArray(claims) ? claims : []
  const byState = summary.byState || {}
  const withoutDebts = rows.filter((row) => !row.cardMissing && row.state !== 'archived' && row.debts && !row.debts.present).length
  const byFile = new Map(rows.map((row) => [row.file, row]))
  const works = queue.slice(0, limit).map((item, index) => {
    const row = byFile.get(item.file) || {}
    const file = item.file || ''
    const prInfo = row.prInfo || null
    return {
      order: index + 1,
      rank: Number.isFinite(item.rank) ? item.rank : index + 1,
      kind: item.kind || 'active',
      title: row.topic || item.topic || (file ? file.replace(/^docs\/sessions\//, '') : 'PR без карточки'),
      file,
      branch: row.branch || '',
      lastTouched: item.lastTouched || row.lastTouched || '',
      reason: item.reason || '',
      pr: prInfo ? '#' + prInfo.number : (row.pr || ''),
      state: row.state || '',
      session: String(row.session || ''),
      prNumber: prInfo ? prInfo.number : null,
      prUrl: prInfo && prInfo.url ? String(prInfo.url) : '',
      debts: row.debts || null,
      claim: Array.isArray(row.claim) ? row.claim : [],
      worktreeExists: Boolean(row.worktreeExists),
      cardMissing: Boolean(row.cardMissing),
      prState: prInfo && prInfo.state ? String(prInfo.state) : '',
    }
  })
  const seenPr = new Set()
  const prs = []
  for (const row of rows) {
    const info = row.prInfo
    if (!info || seenPr.has(info.number)) continue
    seenPr.add(info.number)
    prs.push({
      number: info.number,
      title: String(info.title || ''),
      branch: String(info.branch || ''),
      url: String(info.url || ''),
      draft: Boolean(info.draft),
      checks: String(info.checks || ''),
      review: String(info.review || ''),
      card: row.file || '',
      session: String(row.session || ''),
    })
  }
  prs.sort((a, b) => (b.number || 0) - (a.number || 0))
  const openQuestions = questions.filter((q) => questionState(q, now) !== 'answered')
  const questionList = openQuestions.map((q) => ({
    id: String(q.id || ''),
    text: String(q.text || ''),
    card: String(q.card || ''),
    status: q.status || questionState(q, now),
    ttlDays: Number(q.ttlDays ?? 3),
    createdAt: q.createdAt || '',
    options: Array.isArray(q.options) ? q.options : [],
    recommend: String(q.recommend || ''),
    session: String(q.session || ''),
  }))
  const openCount = questionList.filter((q) => q.status === 'open').length
  const expiredCount = questionList.filter((q) => q.status === 'expired').length
  return {
    ok: errors.length === 0,
    generatedAt: new Date(now).toISOString(),
    source: 'session-dispatcher --inventory/--advice',
    limits: LIMITS,
    quotas: {
      openPrs: prs.length,
      claims: claimList.length,
      openQuestions: openCount,
      expiredQuestions: expiredCount,
      cards: Number(summary.cards) || 0,
      byState: {
        archived: Number(byState.archived) || 0,
        active: Number(byState.active) || 0,
        ready: Number(byState.ready) || 0,
        parked: Number(byState.parked) || 0,
      },
      withoutDebts,
      debtsOpen: Number(summary.debtsOpen) || 0,
      ledgerOpen: ledger && ledger.present ? Number(ledger.open) || 0 : (Number(summary.ledgerOpen) || 0),
      worktreeCards: rows.filter((row) => !row.cardMissing && row.worktreeExists).length,
    },
    works,
    worksTotal: queue.length,
    prs,
    claims: claimList,
    questions: questionList,
    questionsTotal: questionList.length,
    editorial: editorial || { present: false, title: 'Редакция', path: EDITORIAL_PATH, items: [], total: 0, queued: 0, published: 0 },
    report: report || { present: false },
    watchdog: watchdog || { present: false, note: 'запустите node scripts/session-watchdog.mjs' },
    ledger: ledger || { present: false, open: 0, items: [], source: LEDGER_PATH },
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
    claims: readSafe(() => readClaims(root, now), [], errors, 'claims'),
    questions: readSafe(() => readQuestions(root, now), [], errors, 'questions'),
    editorial: editorial || readSafe(() => readEditorialQueue(root), { present: false, title: 'Редакция', path: EDITORIAL_PATH, items: [], total: 0, queued: 0, published: 0 }, errors, 'editorial'),
    report: report || readSafe(() => readLatestReport(root), { present: false }, errors, 'report'),
    watchdog: readSafe(() => readWatchdog(root, now), { present: false, note: 'запустите node scripts/session-watchdog.mjs' }, errors, 'watchdog'),
    ledger: readSafe(() => readLedgerDebts(root), { present: false, open: 0, items: [], source: LEDGER_PATH }, errors, 'ledger'),
    now,
    errors,
    limit,
  })
}
