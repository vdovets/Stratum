#!/usr/bin/env node
/**
 * @file scripts/session-dispatcher.mjs
 * @role Детерминированный диспетчер сессий (0 токенов ИИ): инвентаризация карточек
 *       и PR, очередь «что делать следующим», WIP-лимиты, очередь вопросов и
 *       автопилот `--run` (одна единица — одна чистая headless-сессия).
 * @usage
 *   node scripts/session-dispatcher.mjs --inventory [--json] [--offline]
 *   node scripts/session-dispatcher.mjs --advice [--limit 15] [--json]
 *   node scripts/session-dispatcher.mjs --check [--offline]     # 1 при WIP > лимита
 *   node scripts/session-dispatcher.mjs --questions
 *   node scripts/session-dispatcher.mjs --question-add "<текст>" [--card <путь>] [--options "A|B"] [--recommend "..."]
 *   node scripts/session-dispatcher.mjs --question-answer <id> "<ответ>"
 *   node scripts/session-dispatcher.mjs --run [--json]
 * @invariants Только читает репозиторий; пишет лишь .cache/dispatcher/* (вне git).
 * @exports LIMITS, parseCard, collectCards, listWorktrees, fetchOpenPrs, buildInventory,
 *          adviceQueue, wipVerdict, questionState, addQuestion, answerQuestion,
 *          formatQuestion, triggerQuestions, runAutopilot
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { liveClaims } from './session-claim.mjs'
import { parseDebts } from './lib/session-debts.mjs'
import { isEnabled, disabledMessage } from './lib/script-switch.mjs'
import { ledgerStats } from './lib/duty-ledger.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = resolve(HERE, '..')
const SKIP_CARDS = new Set(['_template.md', 'active.md'])
const DAY_MS = 86400000

/** Лимиты WIP и вопросов (ТЗ §9, 18.12). */
export const LIMITS = { openPrs: 2, activeClaims: 3, openQuestions: 5, ttlDays: 3, staleDays: 2, archiveDays: 7 }

/** Шапка карточки → объект (или null). */
export function frontMatter(text) {
  const source = String(text || '')
  if (!source.startsWith('---\n')) return null
  const end = source.indexOf('\n---', 4)
  if (end < 0) return null
  const data = {}
  for (const line of source.slice(4, end).split('\n')) {
    const match = /^([a-zA-Z_-]+):\s*(.*)$/.exec(line.trim())
    if (match) data[match[1].toLowerCase()] = match[2].replace(/^["']|["']$/g, '').trim()
  }
  return data
}

/** Состояние карточки: явное `state:` или вывод из старого `status:`. */
/** Состояние карточки: явное `state:` или вывод из старого `status:`. */
export function deriveState(data = {}) {
  const state = String(data.state || '').trim()
  if (state) return state
  const raw = data.status
  if (raw === undefined || !String(raw).trim()) return 'archived'
  const status = String(raw).trim().toLowerCase()
  if (/^(припарковано|parked|handoff)/.test(status)) return 'parked'
  if (/^(влито|всё влито|архив|выложено|готово|завершен|закрыт|выполнено|done|closed)/.test(status)) return 'archived'
  if (status.includes('ждёт ревью') || status.includes('ждёт мержа') || status === 'ready') return 'ready'
  return 'active'
}

/** Карточка сессии → запись инвентаря. */
export function parseCard(text, file = '') {
  const data = frontMatter(text) || {}
  const debts = parseDebts(text)
  return {
    file,
    topic: data.topic || '',
    branch: data.branch || '',
    worktree: data.worktree || '',
    pr: data.pr || '',
    prsText: `${data.prs || ''} ${data.pr || ''}`,
    status: data.status || '',
    date: data.date || '',
    lastTouched: data['last-touched'] || data.date || '',
    state: deriveState(data),
    session: data.session || '',
    debts: { present: debts.present, items: debts.items.length, open: debts.open.length, none: debts.none },
    text,
  }
}

/** Все деревья работы (как у git worktree list --porcelain). */
export function listWorktrees(root = DEFAULT_ROOT) {
  try {
    const out = execFileSync('git', ['-C', root, 'worktree', 'list', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const list = []
    let cur = null
    for (const line of out.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) { cur = { path: line.slice(9).trim(), branch: '' }; list.push(cur) }
      else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).trim().replace(/^refs\/heads\//, '')
      else if (cur && line === 'detached') cur.branch = '(detached)'
    }
    return list
  } catch { return [] }
}

function readCardDir(dirRoot) {
  const dir = join(dirRoot, 'docs', 'sessions')
  let names = []
  try { names = readdirSync(dir).sort() } catch { return [] }
  const out = []
  for (const name of names) {
    if (!name.endsWith('.md') || SKIP_CARDS.has(name)) continue
    try { out.push({ name, text: readFileSync(join(dir, name), 'utf8') }) } catch { /* битый файл пропускаем */ }
  }
  return out
}

/**
 * Карточки из корня и из соседних рабочих деревьев (карточка незамерженного
 * PR живёт в его ветке/worktree, а в main её ещё нет — не слепнуть).
 */
export function collectCards({ root = DEFAULT_ROOT, includeWorktrees = false } = {}) {
  const cards = []
  const seen = new Set()
  for (const item of readCardDir(root)) {
    const file = join('docs', 'sessions', item.name)
    const card = parseCard(item.text, file)
    card.root = root
    seen.add(file)
    cards.push(card)
  }
  if (includeWorktrees) {
    for (const wt of listWorktrees(root)) {
      if (resolve(wt.path) === resolve(root) || !existsSync(wt.path)) continue
      for (const item of readCardDir(wt.path)) {
        const file = join('docs', 'sessions', item.name)
        if (seen.has(file)) continue
        const card = parseCard(item.text, file)
        const tokens = branchTokens(card.branch)
        if (wt.branch && tokens.length && !tokens.includes(wt.branch)) continue
        card.root = wt.path
        seen.add(file)
        cards.push(card)
      }
    }
  }
  return cards
}

function branchTokens(branch) {
  return String(branch || '').split(/[→,+]/).map((b) => b.trim()).filter(Boolean)
}

function prNumbers(text) {
  const out = []
  for (const match of String(text || '').matchAll(/(?:#|\b)(\d{2,6})\b/g)) {
    const number = Number(match[1])
    if (!out.includes(number)) out.push(number)
  }
  return out
}

function mainTree(root) {
  try {
    const common = execFileSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return dirname(common)
  } catch { return root }
}

/** Общий корень (главный чекаут): .cache/claims/questions живут там, а не в worktree. */
export function sharedRoot(root = DEFAULT_ROOT) {
  return mainTree(root)
}

/** Открытые пункты очереди долгов inbox/duty/ledger.md. */
export function readLedger(root = DEFAULT_ROOT) {
  try {
    const text = readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
    const { open, total } = ledgerStats(text)
    return { present: true, open, total }
  } catch { return { present: false, open: 0, total: 0 } }
}

/** Выборочный аудит «нет» (10%, детерминированно по хешу пути): какие карточки перепроверить. */
export function sampleNoDebts(cards = [], { ratio = 0.1 } = {}) {
  const none = cards.filter((card) => card.debts && card.debts.none)
  const threshold = Math.max(1, Math.round(ratio * 10))
  return none.filter((card) => {
    let hash = 0
    const source = String(card.file || '')
    for (let i = 0; i < source.length; i += 1) hash = (hash * 31 + source.charCodeAt(i)) >>> 0
    return hash % 10 < threshold
  })
}

function ghToken(root) {
  try { return readFileSync(join(mainTree(root), 'secrets', 'gh-token'), 'utf8').trim() } catch { return '' }
}

function slugOf(root) {
  try {
    const url = execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    const match = url.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/)
    if (match) return { owner: match[1], repo: match[2] }
  } catch { /* не GitHub */ }
  return null
}

/** Открытые PR с проверками и ревью (только чтение, 0 токенов ИИ). */
export async function fetchOpenPrs(root = DEFAULT_ROOT, {
  token = ghToken(root), slug = slugOf(root),
  apiBase = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
  timeoutMs = 12000, fetchImpl = fetch,
} = {}) {
  if (!token || !slug) {
    return { ok: false, reason: token ? 'origin не GitHub' : 'нет secrets/gh-token', prs: [] }
  }
  const headers = {
    Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'stratum-session-dispatcher',
  }
  const get = async (path) => {
    const res = await fetchImpl(apiBase + path, { headers, signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    return res.json()
  }
  try {
    const list = await get(`/repos/${slug.owner}/${slug.repo}/pulls?state=open&per_page=100`)
    const prs = []
    for (const pr of Array.isArray(list) ? list : []) {
      let checks = 'none'
      let review = 'none'
      try {
        const runs = await get(`/repos/${slug.owner}/${slug.repo}/commits/${pr.head.sha}/check-runs?per_page=100`)
        const all = Array.isArray(runs.check_runs) ? runs.check_runs : []
        if (all.length) {
          if (all.some((run) => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(run.conclusion))) checks = 'failure'
          else if (all.some((run) => run.status !== 'completed')) checks = 'pending'
          else checks = 'success'
        }
      } catch { /* нет проверок — none */ }
      try {
        const revs = await get(`/repos/${slug.owner}/${slug.repo}/pulls/${pr.number}/reviews?per_page=100`)
        const states = (Array.isArray(revs) ? revs : []).map((r) => r.state)
        if (states.includes('CHANGES_REQUESTED')) review = 'changes'
        else if (states.includes('APPROVED')) review = 'approved'
      } catch { /* нет ревью — none */ }
      prs.push({
        number: pr.number, title: pr.title, branch: pr.head && pr.head.ref, sha: pr.head && pr.head.sha,
        draft: Boolean(pr.draft), url: pr.html_url, checks, review, createdAt: pr.created_at,
      })
    }
    return { ok: true, prs }
  } catch (error) {
    return { ok: false, reason: 'сеть/API: ' + (error && error.message ? error.message : error), prs: [] }
  }
}

/** Очередь вопросов владельцу: .cache/dispatcher/questions.json (вне git). */
export function questionsFile(root = DEFAULT_ROOT) {
  return join(root, '.cache', 'dispatcher', 'questions.json')
}

export function loadQuestions(root = DEFAULT_ROOT) {
  try {
    const data = JSON.parse(readFileSync(questionsFile(root), 'utf8'))
    if (Array.isArray(data)) return data
    return Array.isArray(data && data.questions) ? data.questions : []
  } catch { return [] }
}

function saveQuestions(root, list) {
  const file = questionsFile(root)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify({ questions: list }, null, 2) + '\n')
}

/** Состояние вопроса: open | expired | answered. */
export function questionState(question, now = Date.now()) {
  if (!question) return 'answered'
  if (question.status === 'answered' || question.status === 'closed') return 'answered'
  const ttl = Number(question.ttlDays ?? LIMITS.ttlDays)
  const created = Date.parse(question.createdAt || '')
  if (Number.isFinite(created) && now > created + ttl * DAY_MS) return 'expired'
  return 'open'
}

export function openQuestions(root = DEFAULT_ROOT, { now = Date.now() } = {}) {
  return loadQuestions(root).filter((q) => questionState(q, now) === 'open')
}

export function unansweredQuestions(root = DEFAULT_ROOT, { now = Date.now() } = {}) {
  return loadQuestions(root).filter((q) => questionState(q, now) !== 'answered')
}

export function expiredQuestions(root = DEFAULT_ROOT, { now = Date.now() } = {}) {
  return loadQuestions(root).filter((q) => questionState(q, now) === 'expired')
}

/** Добавить вопрос; при лимите открытых — отказ (≤5). */
export function addQuestion(root = DEFAULT_ROOT, question = {}, { now = Date.now() } = {}) {
  const list = loadQuestions(root)
  const open = list.filter((q) => questionState(q, now) !== 'answered').length
  if (open >= LIMITS.openQuestions) {
    return { ok: false, error: `вопросов без ответа уже ${open} (лимит ${LIMITS.openQuestions})`, questions: list }
  }
  const text = String(question.text || '').trim()
  if (!text) return { ok: false, error: 'нужен текст вопроса', questions: list }
  const item = {
    id: question.id || 'q-' + now,
    text,
    card: question.card || '',
    session: question.session || '',
    options: Array.isArray(question.options) ? question.options : [],
    recommendation: question.recommendation || '',
    trigger: question.trigger || '',
    dependsOn: Array.isArray(question.dependsOn) ? question.dependsOn : [],
    createdAt: new Date(now).toISOString(),
    ttlDays: Number(question.ttlDays ?? LIMITS.ttlDays),
    status: 'open',
  }
  list.push(item)
  saveQuestions(root, list)
  return { ok: true, question: item, questions: list }
}

export function answerQuestion(root = DEFAULT_ROOT, id, answer, { now = Date.now() } = {}) {
  const list = loadQuestions(root)
  const item = list.find((q) => q.id === id)
  if (!item) return { ok: false, error: 'вопрос не найден: ' + id, questions: list }
  item.status = 'answered'
  item.answer = String(answer || '').trim()
  item.answeredAt = new Date(now).toISOString()
  saveQuestions(root, list)
  return { ok: true, question: item, questions: list }
}

/** Карточка вопроса владельцу ≤10 строк: жирная развилка, варианты, рекомендация, ссылка. */
export function formatQuestion(question) {
  const lines = []
  lines.push('**Развилка:** ' + question.text)
  if (question.context) lines.push(String(question.context).slice(0, 160))
  if (Array.isArray(question.options) && question.options.length) lines.push('Варианты: ' + question.options.join(' / '))
  if (question.recommendation) lines.push('**Рекомендация:** ' + question.recommendation)
  const link = question.link || question.card || (question.session ? 'session: ' + question.session : '')
  if (link) lines.push('Ссылка: ' + link)
  return lines.slice(0, 10)
}

/**
 * Детерминированные триггеры вопроса владельцу (ТЗ §3): не полагаемся на самооценку.
 * changes — строки вида «M docs/x» или {status, path}.
 */
export const QUESTION_TRIGGERS = [
  { name: 'секреты', re: /^secrets\/|(?:^|\/)\.env(?:\.|$)|\.(?:pem|key)$/i },
  { name: 'схема', re: /(?:^|\/)(?:migrations?|schemas?|openapi|swagger)(?:\/|\.|$)|\.schema\.(?:json|ya?ml)$/i },
  { name: 'зависимости', re: /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock|pyproject\.toml|requirements[^/]*\.txt)$/i },
  { name: 'публичные контракты', re: /(?:^|\/)(?:api|contracts?|public)\//i },
]

export function triggerQuestions(changes = []) {
  const hits = []
  for (const change of changes) {
    const raw = typeof change === 'string' ? change : `${change && change.status ? change.status : ''} ${change && change.path ? change.path : ''}`
    const match = /^([A-Z?]+)\s+(.+)$/.exec(raw.trim())
    const status = match ? match[1] : ''
    const path = match ? match[2] : raw.trim()
    for (const trigger of QUESTION_TRIGGERS) {
      if (trigger.re.test(path)) hits.push({ trigger: trigger.name, path, status })
    }
    if (status.startsWith('D')) hits.push({ trigger: 'удаление файлов', path, status })
  }
  return hits
}

/** WIP-вердикт (чистая функция): >2 PR, >3 claim, >5 вопросов → нарушения. */
export function wipVerdict({ openPrs = 0, claims = 0, questions = 0, limits = LIMITS } = {}) {
  const prCount = Array.isArray(openPrs) ? openPrs.length : Number(openPrs) || 0
  const claimCount = Array.isArray(claims) ? claims.length : Number(claims) || 0
  const questionCount = Array.isArray(questions) ? questions.length : Number(questions) || 0
  const violations = []
  if (prCount > limits.openPrs) violations.push(`открытых PR ${prCount} > лимита ${limits.openPrs}`)
  if (claimCount > limits.activeClaims) violations.push(`живых заявок ${claimCount} > лимита ${limits.activeClaims}`)
  if (questionCount > limits.openQuestions) violations.push(`открытых вопросов ${questionCount} > лимита ${limits.openQuestions}`)
  return { ok: violations.length === 0, violations, counts: { openPrs: prCount, claims: claimCount, questions: questionCount } }
}

/** Строки инвентаря: карточки + открытые PR без карточки. */
export function buildInventory({
  cards = [], claims = [], worktrees = [], prs = [], questions = [], now = Date.now(), ledger = null,
} = {}) {
  const nowMs = typeof now === 'number' ? now : Date.parse(now)
  const wtPaths = worktrees.map((w) => (typeof w === 'string' ? w : w.path)).filter(Boolean)
  const rows = []
  for (const card of cards) {
    const numbers = prNumbers(card.prsText || '')
    const tokens = branchTokens(card.branch)
    const prInfo = prs.find((pr) => numbers.includes(pr.number) || tokens.includes(pr.branch)) || null
    const claimHits = claims.filter((claim) => (card.session && claim.session === card.session) || (claim.topic && claim.topic === card.topic))
    const wt = card.worktree
    const wtExists = Boolean(wt) && !['—', '-', 'не зафиксировано', 'нет'].includes(wt) &&
      wtPaths.some((p) => p === wt || p === join(card.root || '', wt) || String(p).endsWith('/' + wt.replace(/^\.?\//, '')))
    rows.push({
      file: card.file,
      session: card.session || (claimHits[0] && claimHits[0].session) || '',
      topic: card.topic,
      branch: card.branch,
      worktree: wt,
      worktreeExists: wtExists,
      pr: card.pr,
      prInfo,
      state: card.state,
      status: card.status,
      date: card.date,
      lastTouched: card.lastTouched,
      debts: card.debts,
      claim: claimHits.map((claim) => claim.id),
      cardMissing: false,
    })
  }
  for (const pr of prs) {
    if (rows.some((row) => row.prInfo && row.prInfo.number === pr.number)) continue
    rows.push({
      file: null, topic: pr.title || '', branch: pr.branch || '', worktree: '', worktreeExists: false,
      session: '',
      pr: '#' + pr.number, prInfo: pr, state: 'active', status: '', date: pr.createdAt ? String(pr.createdAt).slice(0, 10) : '',
      lastTouched: pr.createdAt ? String(pr.createdAt).slice(0, 10) : '', debts: { present: false, items: 0, open: 0, none: false },
      claim: [], cardMissing: true,
    })
  }
  const summary = {
    ledgerOpen: Number(ledger && ledger.open) || 0,
    cards: rows.filter((row) => !row.cardMissing).length,
    byState: {},
    debtsOpen: rows.filter((row) => row.debts.open > 0).length,
    openPrs: prs.length,
    claims: claims.length,
    openQuestions: questions.filter((q) => questionState(q, nowMs) === 'open').length,
    expiredQuestions: questions.filter((q) => questionState(q, nowMs) === 'expired').length,
  }
  for (const row of rows) if (!row.cardMissing) summary.byState[row.state] = (summary.byState[row.state] || 0) + 1
  return { summary, rows }
}

/**
 * Очередь «что следующим»: разблокирующее → ready (зелёный+ревью) → старейший
 * active → stale/parked (handoff, освободить слот). Объяснение — в reason.
 */
export function adviceQueue(rows, { now = Date.now(), questions = [], limits = LIMITS } = {}) {
  const nowMs = typeof now === 'number' ? now : Date.parse(now)
  const frozen = new Set()
  for (const q of questions) {
    if (questionState(q, nowMs) !== 'expired') continue
    for (const dep of q.dependsOn || []) frozen.add(dep)
  }
  const queue = []
  for (const row of rows) {
    if (row.cardMissing) {
      if (row.prInfo) {
        const ready = row.prInfo.checks === 'success'
        queue.push({
          kind: ready ? 'ready' : 'active', rank: ready ? 2 : 3, file: null, topic: row.topic,
          lastTouched: row.lastTouched || '',
          reason: `PR #${row.prInfo.number} без карточки — проверки ${row.prInfo.checks}, ревью ${row.prInfo.review}`,
        })
      }
      continue
    }
    if (row.state === 'archived') continue
    if (frozen.has(row.file) || frozen.has(row.topic)) {
      queue.push({ kind: 'frozen', rank: 9, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '', reason: 'заморожено: просроченный вопрос владельцу' })
      continue
    }
    const pr = row.prInfo
    if (pr && pr.checks === 'success' && pr.review === 'approved') {
      queue.push({ kind: 'unblock', rank: 1, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '', reason: `PR #${pr.number}: проверки зелёные, ревью одобрено — мерж разблокирует слоты` })
      continue
    }
    if (pr && pr.checks === 'success') {
      queue.push({ kind: 'ready', rank: 2, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '', reason: `PR #${pr.number}: зелёный, ревью ${pr.review} — ревью и мерж` })
      continue
    }
    if (row.state === 'ready') {
      queue.push({ kind: 'ready', rank: 2, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '', reason: 'состояние ready — довести до мержа' })
      continue
    }
    const touched = Date.parse(row.lastTouched || '')
    const age = Number.isFinite(touched) ? (nowMs - touched) / DAY_MS : Infinity
    if (row.state === 'parked' || !Number.isFinite(touched) || age > limits.staleDays) {
      const days = Number.isFinite(age) ? Math.floor(age) : '?'
      const overdue = Number.isFinite(age) && age > limits.archiveDays
      queue.push({
        kind: 'stale', rank: 4, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '',
        reason: `stale/parked: нет движения ${days} дн. — handoff ≤40 строк, снять claim, освободить слот` +
          (overdue ? `; >${limits.archiveDays} дн. → вопрос «в архив?»` : ''),
      })
      continue
    }
    queue.push({
      kind: 'active', rank: 3, file: row.file, topic: row.topic, lastTouched: row.lastTouched || '',
      reason: `active с ${row.lastTouched} — старейшая по движению`,
    })
  }
  queue.sort((a, b) => a.rank - b.rank || String(a.lastTouched).localeCompare(String(b.lastTouched)) || String(a.file || '').localeCompare(String(b.file || '')))
  return queue
}

function formatInventory({ summary, rows }) {
  const lines = []
  lines.push(`карточек ${summary.cards}, состояний ${JSON.stringify(summary.byState)}, PR ${summary.openPrs}, claim ${summary.claims}, вопросов ${summary.openQuestions} (просрочено ${summary.expiredQuestions}), долгов в ledger ${summary.ledgerOpen}`)
  lines.push('| карточка | ветка | state | last-touched | PR | проверки | ревью | claim | долги | дерево |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|')
  const cards = rows.filter((row) => !row.cardMissing)
  for (const row of cards) {
    const name = row.file ? row.file.replace(/^docs\/sessions\//, '') : '—'
    const pr = row.prInfo ? '#' + row.prInfo.number : (row.pr || '—')
    const checks = row.prInfo ? row.prInfo.checks : '—'
    const review = row.prInfo ? row.prInfo.review : '—'
    const claim = row.claim.length ? row.claim.map((id) => id.slice(0, 12)).join(',') : '—'
    const debts = row.debts.present ? `${row.debts.items - row.debts.open}/${row.debts.items}${row.debts.open ? ' ⚠' : ''}` : '—'
    const wt = row.worktreeExists ? 'есть' : (row.worktree ? 'нет' : '—')
    lines.push(`| ${name} | ${row.branch || '—'} | ${row.state} | ${row.lastTouched || '—'} | ${pr} | ${checks} | ${review} | ${claim} | ${debts} | ${wt} |`)
  }
  const missing = rows.filter((row) => row.cardMissing)
  for (const row of missing) {
    const pr = row.prInfo
    lines.push(`| — (PR #${pr.number} без карточки) | ${pr.branch || '—'} | — | ${row.lastTouched || '—'} | #${pr.number} | ${pr.checks} | ${pr.review} | — | — | — |`)
  }
  return lines.join('\n')
}

function formatAdvice(queue, { limit }) {
  const lines = []
  const shown = queue.slice(0, limit || 15)
  lines.push(`очередь: ${queue.length} единиц (показаны ${shown.length})`)
  for (const item of shown) {
    lines.push(`${item.rank}. [${item.kind}] ${item.file || 'PR'} — ${item.reason}`)
  }
  const rest = queue.length - shown.length
  if (rest > 0) lines.push(`… ещё ${rest}`)
  return lines.join('\n')
}

function valueFlag(argv, name, fallback = '') {
  const eq = argv.find((arg) => arg.startsWith(name + '='))
  if (eq) return eq.slice(name.length + 1)
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}

function headlessReady() {
  try {
    // Проба профиля: dsh headless сам пишет cordis.yml; граница песочницы даёт EACCES.
    const result = spawnSync('dsh', ['headless', '--help'], { encoding: 'utf8', timeout: 15000 })
    const text = `${result.stdout || ''}\n${result.stderr || ''}`
    if (result.error) return { ok: false, reason: (result.error.code || 'ошибка') + ': ' + result.error.message }
    if (/EACCES|permission denied/i.test(text)) {
      const line = text.split('\n').find((item) => /EACCES|permission denied/i.test(item)) || 'EACCES'
      return { ok: false, reason: 'EACCES: ' + line.trim() }
    }
    if (result.status !== 0) return { ok: false, reason: 'dsh headless --help: код ' + result.status }
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: String(error && error.message ? error.message : error) }
  }
}

function appendRunLog(root, entry) {
  const file = join(root, '.cache', 'dispatcher', 'run.jsonl')
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify(entry) + '\n')
  return file
}

/** Результат диспетчера — в карточку единицы (last-touched + строка в «Сделано»). */
function recordInCard(root, unit, line, today) {
  if (!unit) return false
  const file = join(root, unit)
  if (!existsSync(file)) return false
  let text = readFileSync(file, 'utf8')
  if (!text.startsWith('---\n')) return false
  if (/^last-touched:.*$/m.test(text)) text = text.replace(/^last-touched:.*$/m, `last-touched: ${today}`)
  if (/^## Сделано\s*$/m.test(text) && !text.includes(line)) {
    text = text.replace(/^(## Сделано\s*)$/m, `$1\n- ${line}`)
  }
  writeFileSync(file, text)
  return true
}

/**
 * Автопилот: одна единица → одна чистая headless-сессия с промтом
 * «прочитай файл X и продолжай». Если профиль headless недоступен — dry-run
 * с записью в отчёт, не скрывая.
 */
export function runAutopilot({
  root = DEFAULT_ROOT, now = Date.now(), queue, unit = '', spawnImpl = spawnSync, ready = headlessReady(),
} = {}) {
  const items = Array.isArray(queue) ? queue : []
  const pick = unit ? items.find((item) => item.file === unit || item.file === join('docs', 'sessions', unit)) : items.find((item) => item.file)
  if (!pick) return { ok: true, mode: 'none', message: 'очередь пуста — единиц для автопилота нет' }
  const prompt = `прочитай файл ${pick.file} и продолжай`
  const base = { at: new Date(now).toISOString(), unit: pick.file, kind: pick.kind, prompt }
  if (!ready.ok) {
    const entry = { ...base, mode: 'dry-run', reason: ready.reason }
    appendRunLog(root, entry)
    recordInCard(root, pick.file, `диспетчер: dry-run — ${ready.reason}`, new Date(now).toISOString().slice(0, 10))
    return { ok: true, mode: 'dry-run', reason: ready.reason, unit: pick.file, prompt, message: `dry-run: dsh headless недоступен (${ready.reason}); единица ${pick.file}; промт «${prompt}»; запись в .cache/dispatcher/run.jsonl` }
  }
  const result = spawnImpl('dsh', ['headless', prompt], { cwd: root, encoding: 'utf8', timeout: 30 * 60 * 1000 })
  const entry = { ...base, mode: 'ran', exitCode: result.status, signal: result.signal || null }
  appendRunLog(root, entry)
  recordInCard(root, pick.file, `диспетчер: headless код ${result.status} — ${base.at}`, new Date(now).toISOString().slice(0, 10))
  try {
    const indexScript = join(root, 'scripts', 'sessions-index.mjs')
    if (existsSync(indexScript)) spawnImpl(process.execPath, [indexScript], { cwd: root, stdio: 'ignore' })
  } catch { /* индекс не критичен */ }
  return { ok: result.status === 0, mode: 'ran', unit: pick.file, prompt, exitCode: result.status, message: `headless завершён с кодом ${result.status}` }
}

function help() {
  return [
    'session-dispatcher: диспетчер сессий и автопилот (0 токенов ИИ)',
    '  --inventory [--json] [--offline]   таблица + JSON: карточка, ветка, PR, checks, review, claim, долги',
    '  --advice [--limit 15] [--json]     очередь с объяснением: unblock → ready → active → stale',
    '  --check [--offline]                код 1 при WIP > 2 открытых PR / 3 claim / 5 вопросов (без сети — предупреждение)',
    '  --questions                        открытые вопросы владельцу',
    '  --question-add "<текст>" [--card <путь>] [--options "A|B"] [--recommend "..."]',
    '  --question-answer <id> "<ответ>"',
    '  --run [--unit <карточка>]          автопилот: одна единица — чистая dsh headless-сессия (при EACCES — dry-run)',
    '  --triggers [--changes "M путь,D путь"] [--base origin/main]  детерминированные триггеры вопроса',
    '  --audit-debts                      выборка 10% карточек с «нет» для перепроверки',
    '  --question-add ... [--changes "M путь,D путь"]  триггеры попадают в trigger вопроса',
    '  --root <путь>                      корень репозитория (тесты)',
  ].join('\n')
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) { console.log(help()); return 0 }
  if (argv.includes('--run') && !isEnabled('script:session-dispatcher')) { console.error(disabledMessage('script:session-dispatcher')); return 2 }
  const root = resolve(valueFlag(argv, '--root', DEFAULT_ROOT))
  const cacheRoot = sharedRoot(root)
  const json = argv.includes('--json')
  const offline = argv.includes('--offline')
  const now = Date.now()

  const needInventory = argv.includes('--inventory') || argv.includes('--advice') || argv.includes('--run')
  const needCheck = argv.includes('--check')
  const needQuestions = argv.includes('--questions')

  if (argv.includes('--question-add')) {
    const text = valueFlag(argv, '--question-add', '')
    const options = valueFlag(argv, '--options', '') ? valueFlag(argv, '--options', '').split('|').map((s) => s.trim()).filter(Boolean) : []
    const result = addQuestion(cacheRoot, {
      text,
      card: valueFlag(argv, '--card', ''),
      options,
      recommendation: valueFlag(argv, '--recommend', ''),
      trigger: valueFlag(argv, '--trigger', '') || (() => { const changes = valueFlag(argv, '--changes', '').split(',').map((s) => s.trim()).filter(Boolean); return [...new Set(triggerQuestions(changes).map((h) => h.trigger))].join(', ') })(),
      dependsOn: valueFlag(argv, '--depends', '') ? valueFlag(argv, '--depends', '').split(',').map((s) => s.trim()).filter(Boolean) : [],
    }, { now })
    if (!result.ok) { console.error('ошибка: ' + result.error); return 1 }
    console.log(formatQuestion(result.question).join('\n'))
    return 0
  }
  if (argv.includes('--question-answer')) {
    const id = valueFlag(argv, '--question-answer', '')
    const answer = valueFlag(argv, '--answer', '') || argv[argv.indexOf('--question-answer') + 2] || ''
    const result = answerQuestion(cacheRoot, id, answer, { now })
    if (!result.ok) { console.error('ошибка: ' + result.error); return 1 }
    console.log('вопрос ' + id + ' закрыт ответом: ' + answer)
    return 0
  }
  if (needQuestions) {
    const list = loadQuestions(cacheRoot)
    if (!list.length) { console.log('вопросов нет (.cache/dispatcher/questions.json пуст или отсутствует)'); return 0 }
    for (const q of list) {
      console.log(`[${questionState(q, now)}] ${q.id} · ${q.card || 'без карточки'} · ${q.text}`)
    }
    return 0
  }
  if (argv.includes('--triggers')) {
    const baseRef = valueFlag(argv, '--base', 'origin/main')
    let diffText = valueFlag(argv, '--changes', '')
    if (!diffText) {
      try { diffText = execFileSync('git', ['-C', root, 'diff', '--name-status', `${baseRef}...HEAD`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { diffText = '' }
    }
    const changes = diffText.split(/[\r\n,]+/).map((line) => line.trim()).filter(Boolean)
    const hits = triggerQuestions(changes)
    if (json) { console.log(JSON.stringify({ changes, hits }, null, 2)); return 0 }
    if (!hits.length) { console.log('триггеров нет'); return 0 }
    for (const hit of hits) console.log(`${hit.trigger}: ${[hit.status, hit.path].filter(Boolean).join(' ')}`)
    return 0
  }
  if (argv.includes('--audit-debts')) {
    const cards = collectCards({ root, includeWorktrees: true })
    const sample = sampleNoDebts(cards)
    const total = cards.filter((card) => card.debts && card.debts.none).length
    if (json) { console.log(JSON.stringify({ total, sample: sample.map((card) => card.file) }, null, 2)); return 0 }
    console.log(`аудит «нет» (10%): ${sample.length} из ${total}`)
    for (const card of sample) console.log('- ' + card.file)
    return 0
  }
  if (needInventory || needCheck) {
    const cards = needInventory ? collectCards({ root, includeWorktrees: true }) : []
    const claims = liveClaims({ root: cacheRoot, now })
    const worktrees = listWorktrees(root)
    let prs = []
    let online = false
    if (!offline) {
      const result = await fetchOpenPrs(root)
      if (result.ok) { prs = result.prs; online = true }
    }
    const questions = loadQuestions(cacheRoot)

    if (needCheck) {
      const unanswered = unansweredQuestions(cacheRoot, { now }).length
      const verdict = wipVerdict({ openPrs: prs.length, claims: claims.length, questions: unanswered })
      if (!online) {
        const local = wipVerdict({ openPrs: 0, claims: claims.length, questions: unanswered })
        console.log('предупреждение: без сети — проверка открытых PR пропущена')
        if (local.ok) return 0
        for (const violation of local.violations) console.error('НАРУШЕНО: ' + violation)
        return 1
      }
      if (verdict.ok) {
        console.log(`WIP в норме: PR ${verdict.counts.openPrs}/${LIMITS.openPrs}, claim ${verdict.counts.claims}/${LIMITS.activeClaims}, вопросы ${verdict.counts.questions}/${LIMITS.openQuestions}`)
        return 0
      }
      for (const violation of verdict.violations) console.error('НАРУШЕНО: ' + violation)
      return 1
    }

    if (!online && !offline) (json ? console.error : console.log)('предупреждение: без сети — PR/checks/review не прочитаны (инвентарь без GitHub)')
    const inventory = buildInventory({ cards, claims, worktrees, prs, questions, now, ledger: readLedger(cacheRoot) })
    if (argv.includes('--advice') && !argv.includes('--inventory')) {
      const queue = adviceQueue(inventory.rows, { now, questions })
      if (json) { console.log(JSON.stringify({ generatedAt: new Date(now).toISOString(), queue, summary: inventory.summary }, null, 2)); return 0 }
      console.log(formatAdvice(queue, { limit: Number(valueFlag(argv, '--limit', '15')) || 15 }))
      return 0
    }
    if (argv.includes('--run') && !argv.includes('--inventory')) {
      const queue = adviceQueue(inventory.rows, { now, questions })
      const result = runAutopilot({ root: cacheRoot, now, queue, unit: valueFlag(argv, '--unit', '') })
      if (json) { console.log(JSON.stringify(result, null, 2)); return 0 }
      console.log(result.message)
      return result.ok ? 0 : 1
    }
    if (json) { console.log(JSON.stringify({ generatedAt: new Date(now).toISOString(), ...inventory }, null, 2)); return 0 }
    console.log(formatInventory(inventory))
    return 0
  }

  console.log(help())
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}
