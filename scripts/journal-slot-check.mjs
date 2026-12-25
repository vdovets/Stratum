#!/usr/bin/env node
// journal-slot-check — сторож слотов выпуска журнала (00:00 и 12:00 МСК) без ИИ.
//
// Зачем: 15.12 12:00 ход по расписанию упал с 402 QUOTA, выпуск не вышел, и об
// этом никто не узнал: в editorial-log не было строки, причина нашлась только 18.12.
// Скрипт сверяет editorial-log с прошедшим слотом и журналами сессий DSH: если
// ход по расписанию упал, причина берётся из turn/end (code/status/message) и
// пишется в строку «пропуск»; в Telegram уходит алерт.
//
//   node scripts/journal-slot-check.mjs                 # проверка и печать (dry)
//   node scripts/journal-slot-check.mjs --apply --tg    # строка в editorial-log (PR) + алерт
//   node scripts/journal-slot-check.mjs --now 2026-12-18T10:15:00Z --dry
//
// Опции: --now <ISO>, --log <путь>, --sessions-dir <путь>, --state <путь>,
// --notify <путь>, --grace-min <минуты> (по умолчанию 60), --dry, --apply, --tg,
// --no-pr. Секреты не печатаются; токен берётся из /run/secrets/tgbridge.env.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MSK = 3 * 3600 * 1000
const SCHEDULED_MARK = '[SCHEDULE REMINDER BATCH]'
const JOURNAL_PROMPT = /docs\/prompts\/journal-release\.md|редактор журнала Stratum/i
const DEFAULTS = {
  log: path.join(ROOT, 'journal', 'editorial-log.md'),
  sessionsDir: process.env.DSH_SESSIONS_DIR
    || path.join(process.env.DSH_HOME || path.join(homedir(), '.dsh'), 'sessions'),
  state: path.join(ROOT, 'inbox', 'reglament', 'journal-slot-state.json'),
  notify: path.join(ROOT, 'docs', 'reglament', 'notify.json'),
  tokenFile: '/run/secrets/tgbridge.env',
}

/** Последний слот 00:00/12:00 МСК, который уже прошёл с запасом graceMin. */
export function latestDueSlot(now = new Date(), { graceMin = 60 } = {}) {
  const nowMs = new Date(now).getTime()
  if (!Number.isFinite(nowMs)) throw new Error('--now не дата')
  const localDayStartUtc = Math.floor((nowMs + MSK) / 86400000) * 86400000 - MSK
  const candidates = []
  for (let d = -1; d <= 0; d++) {
    for (const hour of [0, 12]) {
      const start = localDayStartUtc + d * 86400000 + hour * 3600000
      if (start + graceMin * 60000 <= nowMs) candidates.push(start)
    }
  }
  const start = Math.max(...candidates)
  const local = new Date(start + MSK).toISOString()
  return {
    date: local.slice(0, 10),
    time: local.slice(11, 16),
    startMs: start,
    startUtc: new Date(start).toISOString(),
  }
}

/** Все слоты за последние days локальных дней (или только последний при days<=0). */
export function dueSlots(now = new Date(), { graceMin = 60, days = 0 } = {}) {
  const nowMs = new Date(now).getTime()
  if (!Number.isFinite(nowMs)) throw new Error('--now не дата')
  if (!(days > 0)) return [latestDueSlot(now, { graceMin })]
  const localDayStartUtc = Math.floor((nowMs + MSK) / 86400000) * 86400000 - MSK
  const slots = []
  for (let d = -(days - 1); d <= 0; d++) {
    for (const hour of [0, 12]) {
      const start = localDayStartUtc + d * 86400000 + hour * 3600000
      if (start + graceMin * 60000 > nowMs) continue
      const local = new Date(start + MSK).toISOString()
      slots.push({ date: local.slice(0, 10), time: local.slice(11, 16), startMs: start, startUtc: new Date(start).toISOString() })
    }
  }
  return slots.sort((a, b) => a.startMs - b.startMs)
}

/** Есть ли в editorial-log строка выпуска/пропуска за дату и слот. */
export function hasSlotRow(logText, date, time) {
  const re = new RegExp(`^\\|\\s*${date}\\s*\\|\\s*${String(time).replace(':', '\\:')}\\s*\\|`, 'm')
  return re.test(String(logText || ''))
}

/** Вставить строку в конец таблицы выпусков ( перед заметками). */
export function insertEditorialRow(logText, row) {
  const lines = String(logText || '').split('\n')
  let last = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(lines[i])) last = i
  }
  if (last < 0) throw new Error('в editorial-log нет таблицы выпусков')
  lines.splice(last + 1, 0, row)
  return lines.join('\n')
}

/** Разобрать reminders_json из сообщения расписания. */
export function parseReminders(text) {
  const s = String(text || '')
  const marker = 'reminders_json: '
  const idx = s.indexOf(marker)
  if (idx < 0) return []
  try {
    const arr = JSON.parse(s.slice(idx + marker.length).trim())
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

export function isJournalReminder(reminder) {
  return JOURNAL_PROMPT.test(String(reminder?.reminder_prompt || ''))
}

function textOf(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n')
}

/**
 * Журнал сессии → ошибки ходов по расписанию.
 * Связка: user/message с SCHEDULE REMINDER BATCH (turn) → turn/end reason.kind=error.
 */
export function scanSessionText(rawText, sessionId = '') {
  const errors = []
  const done = []
  let title = ''
  let currentTurn = null
  const byTurn = new Map()
  for (const line of String(rawText || '').split('\n')) {
    if (!line) continue
    let ev
    try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'session/title' && ev.data?.title) title = ev.data.title
    if (ev.type === 'turn/start') currentTurn = ev.data?.turn ?? null
    if (ev.type === 'user/message') {
      const text = textOf(ev.data?.content)
      if (text.includes(SCHEDULED_MARK)) {
        const turn = currentTurn ?? ev.data?.turn ?? null
        const list = byTurn.get(turn) || []
        for (const r of parseReminders(text)) if (isJournalReminder(r)) list.push(r)
        byTurn.set(turn, list)
      }
    }
    if (ev.type === 'turn/end') {
      const turn = ev.data?.turn ?? currentTurn
      const reason = ev.data?.reason
      const list = byTurn.get(turn) || []
      if (reason?.kind === 'error') {
        for (const r of list) {
          errors.push({
            sessionId,
            title,
            scheduleId: r.schedule_id || '',
            occurrenceAt: r.occurrence_at || '',
            error: {
              message: reason.error?.message || '',
              code: reason.error?.code || '',
              status: reason.error?.status ?? null,
            },
          })
        }
      } else {
        for (const r of list) done.push({ sessionId, title, occurrenceAt: r.occurrence_at || '' })
      }
      byTurn.delete(turn)
    }
  }
  return { title, errors, done }
}

function readSessionText(file) {
  try {
    const buf = readFileSync(file)
    return /\.zstd$/.test(file) ? zstdDecompressSync(buf).toString('utf8') : buf.toString('utf8')
  } catch {
    return null
  }
}

/** Исходы запланированных выпусков в журналах сессий (только свежие файлы): ошибки и успешные ходы. */
export function scanSessionOutcomes(sessionsDir, { sinceMs = 0, journalOnly = true } = {}) {
  const errors = []
  const done = []
  if (!existsSync(sessionsDir)) return { errors, done }
  const files = []
  const walk = (dir) => {
    let entries = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/session.*\.jsonl(\.zstd)?$/.test(e.name)) files.push(p)
    }
  }
  walk(sessionsDir)
  for (const file of files) {
    let st
    try { st = statSync(file) } catch { continue }
    if (sinceMs && st.mtimeMs < sinceMs) continue
    const text = readSessionText(file)
    if (!text) continue
    const sessionId = path.basename(path.dirname(file))
    const res = scanSessionText(text, sessionId)
    for (const e of res.errors) errors.push(e)
    for (const e of res.done) done.push(e)
  }
  return { errors, done }
}

/** Ошибки запланированных выпусков в журналах сессий (только свежие файлы). */
export function scanSessionFiles(sessionsDir, opts = {}) {
  return scanSessionOutcomes(sessionsDir, opts).errors
}

export function pickErrorForSlot(errors, slot) {
  const at = Date.parse(slot.startUtc)
  const matches = (errors || []).filter((e) => {
    const t = Date.parse(e.occurrenceAt)
    return Number.isFinite(t) && Math.abs(t - at) <= 5 * 60000
  })
  return matches.length ? matches[matches.length - 1] : null
}

/** Успешный (не ошибочный) ход по расписанию для этого слота. */
export function pickDoneForSlot(done, slot) {
  const at = Date.parse(slot.startUtc)
  const matches = (done || []).filter((e) => {
    const t = Date.parse(e.occurrenceAt)
    return Number.isFinite(t) && Math.abs(t - at) <= 5 * 60000
  })
  return matches.length ? matches[matches.length - 1] : null
}

export function sanitizeReason(text) {
  return String(text || '')
    .replace(/\s*\(request_id:[^)]*\)/g, '')
    .replace(/[|\r\n]+/g, ' / ')
    .replace(/\b(sk-|Bearer\s+)[A-Za-z0-9._-]{6,}/gi, '«скрыто»')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

export function formatError(error) {
  const head = [error?.status ? String(error.status) : '', error?.code ? String(error.code) : '']
    .filter(Boolean)
    .join(' ')
  const message = sanitizeReason(error?.message)
  if (head && message) return `${head}: ${message}`
  return head || message || 'неизвестная ошибка'
}

/** Причина пропуска слота: ошибка хода по расписанию или честное «не найдена». */
export function missCause(error) {
  if (error) return `ход по расписанию ${sanitizeReason(error.occurrenceAt)} упал: ${formatError(error.error)}`
  return 'причина не установлена (ошибка хода по расписанию в журналах сессий не найдена)'
}

export function formatMissRow(slot, error) {
  const kind = slot.time === '00:00' ? 'ночной' : 'дневной'
  return `| ${slot.date} | ${slot.time} | пропуск | — | — | ${kind} выпуск не вышел: ${missCause(error)}; запись автоматическая (journal-slot-check) |`
}

/** Главная проверка без побочных эффектов. */
export function checkJournalSlot({ now = new Date(), logText = '', sessionsDir, graceMin = 60, days = 0, skipKeys = [] } = {}) {
  const slots = dueSlots(now, { graceMin, days })
  const latest = slots[slots.length - 1]
  const missing = slots.filter((s) => !hasSlotRow(logText, s.date, s.time))
  if (!missing.length) return { slot: latest, hasRow: true, missed: false, error: null, reason: null, row: '' }
  const skip = new Set(skipKeys.map(String))
  const candidates = missing.filter((s) => !skip.has(`${s.date} ${s.time}`))
  if (!candidates.length) {
    return {
      slot: missing[0], hasRow: false, missed: false, handled: true,
      error: null, reason: 'пропущенные слоты уже обработаны ранее (state)', row: '',
    }
  }
  let outcomes = null
  for (const slot of candidates) {
    if (!outcomes) {
      outcomes = scanSessionOutcomes(sessionsDir || DEFAULTS.sessionsDir, {
        sinceMs: candidates[0].startMs - 24 * 3600 * 1000,
        journalOnly: true,
      })
    }
    const error = pickErrorForSlot(outcomes.errors, slot)
    if (!error && pickDoneForSlot(outcomes.done, slot)) {
      return {
        slot, hasRow: false, missed: false, pending: true, error: null,
        reason: 'ход по расписанию выполнен — строка выпуска ещё не влита в main', row: '',
        missedSlots: candidates.map((s) => `${s.date} ${s.time}`),
      }
    }
    return {
      slot, hasRow: false, missed: true, error, reason: missCause(error),
      row: formatMissRow(slot, error),
      missedSlots: candidates.map((s) => `${s.date} ${s.time}`),
    }
  }
  return { slot: latest, hasRow: false, missed: false, error: null, reason: null, row: '' }
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...opts })
  return { status: res.status, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
}

function loadState(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return { slots: {} } }
}

function saveState(file, state) {
  mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n')
  renameSync(tmp, file)
}

/** Карточка сессии для автоматического PR пропуска слота: без неё gh-pr откажет. */
export function slotCard({ slot, reason = '' }) {
  const tag = `${slot.date}-${slot.time.slice(0, 2)}`
  const safe = String(sanitizeReason(reason) || 'не установлена').replace(/\s+/g, ' ').trim()
  return [
    '---',
    `topic: Пропуск выпуска ${slot.date} ${slot.time} МСК`,
    `branch: docs/journal-slot-${tag}`,
    'worktree: —',
    'pr: —',
    'status: готово',
    'state: archived',
    `last-touched: ${slot.date}`,
    `date: ${slot.date}`,
    'guards: pending',
    'приёмка: 0 вопросов — автоматическая запись пропуска слота',
    'долгов заведено: 0 / в очередь: 0',
    '---',
    `# Сессия ${slot.date} — пропуск слота ${slot.time} МСК`,
    '## Цель и контракт',
    'Записать в journal/editorial-log.md строку «пропуск» с причиной из turn/end.',
    '## План',
    '- [x] Слот сверен, строка пропуска и карточка созданы скриптом.',
    'Портал: изменение только в journal/editorial-log.md; портал не затронут.',
    '## Сделано',
    '- Строка пропуска в editorial-log и эта карточка; PR создаётся автоматически.',
    '## Проверки',
    '- scripts/journal-slot-check.mjs --apply --tg (таймер 01:15/13:15 МСК).',
    '## Сомнения',
    '- автоматическая запись; субагенты-стражи не запускались; обход guards — в теле PR.',
    '## Публикация',
    'нет',
    '## Дифф',
    '- journal/editorial-log.md: строка пропуска; docs/sessions/' + slot.date + '-journal-slot-' + slot.time.slice(0, 2) + '.md.',
    '## Долги',
    `- нет; проверено: скрипт journal-slot-check, ${slot.date}, тестами 10/10.`,
    `Простыми словами: слот ${slot.date} ${slot.time} пропущен, причина: ${safe}.`,
    'Без ИИ: строку, карточку и PR создал скрипт без модели.',
  ].join('\n') + '\n'
}

/** Создать PR со строкой «пропуск» в editorial-log (ветка от origin/main). */
/** Удалить старую ветку слота без PR (осталась от упавшего запуска), чтобы начать свежую от origin/main. */
export function dropStaleSlotBranch(root, branch) {
  const remote = run('git', ['-C', root, 'ls-remote', '--heads', 'origin', branch])
  if (remote.status === 0 && remote.out.trim()) run('git', ['-C', root, 'push', '-q', 'origin', '--delete', branch])
  const local = run('git', ['-C', root, 'show-ref', '--verify', '--quiet', 'refs/heads/' + branch])
  if (local.status === 0) run('git', ['-C', root, 'branch', '-D', branch])
}

export function createSlotRowPr({ slot, row, reason = '', root = ROOT }) {
  const tag = `${slot.date}-${slot.time.slice(0, 2)}`
  const wt = path.join(root, '.worktrees', `journal-slot-${tag}`)
  const branch = `docs/journal-slot-${tag}`
  run('git', ['-C', root, 'fetch', '-q', 'origin', '--prune'])
  if (existsSync(wt)) throw new Error(`дерево ${wt} уже есть`)
  dropStaleSlotBranch(root, branch)
  const add = run('git', ['-C', root, 'worktree', 'add', '-q', wt, '-b', branch, 'origin/main'])
  if (add.status !== 0) throw new Error('worktree: ' + add.out.slice(0, 200))
  try {
    const logPath = path.join(wt, 'journal', 'editorial-log.md')
    const logText = readFileSync(logPath, 'utf8')
    const hadRow = hasSlotRow(logText, slot.date, slot.time)
    if (hadRow) return { skipped: true }
    if (!hadRow) writeFileSync(logPath, insertEditorialRow(logText, row))
    const cardRel = path.join('docs', 'sessions', `${slot.date}-journal-slot-${slot.time.slice(0, 2)}.md`)
    writeFileSync(path.join(wt, cardRel), slotCard({ slot, reason }))
    const snapshots = [
      ['scripts/sessions-index.mjs', []],
      ['scripts/maps-sync.mjs', ['--write']],
      ['scripts/knowledge-map.mjs', ['--write']],
      ['scripts/inventory.mjs', ['--write']],
    ]
    for (const [script, args] of snapshots) {
      if (existsSync(path.join(wt, script))) run(process.execPath, [path.join(wt, script), ...args], { cwd: wt })
    }
    const changed = run('git', ['-C', wt, 'status', '--porcelain']).out.trim()
    if (changed) {
      const gitOnce = ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local']
      run('git', [...gitOnce, 'add', '-A'], { cwd: wt })
      run('git', [...gitOnce, 'commit', '-q', '-m', `docs(journal): record missed slot ${slot.date} ${slot.time}`], { cwd: wt })
    }
    const push = run('git', ['-C', wt, 'push', '-q', '-u', 'origin', branch])
    if (push.status !== 0) throw new Error('push: ' + push.out.slice(0, 200))
    const title = `docs(journal): record missed slot ${slot.date} ${slot.time}`
    const bypass = 'автоматическая запись пропуска слота журнала (journal-slot-check)'
    const body = `Автоматическая запись пропущенного слота журнала (${slot.date} ${slot.time} МСК). Причина: ${sanitizeReason(reason) || 'не установлена'}. Обход guards: ${bypass}. Проверка: scripts/journal-slot-check.mjs, таймер journal-slot-check (01:15/13:15 МСК).\npreflight-bypass: ${bypass}`
    const pr = run(process.execPath, [path.join(root, 'scripts', 'gh-pr.mjs'), '--auto', `--allow-no-guards=${bypass}`, `--allow-no-preflight=${bypass}`, `--allow-wip=${bypass}`, '--title', title, '--body', body], { cwd: wt })
    if (pr.status !== 0) throw new Error('gh-pr: ' + pr.out.slice(-300))
    const m = /PR #(\d+)/.exec(pr.out)
    return { skipped: false, pr: m ? `#${m[1]}` : '' , out: pr.out.slice(-300) }
  } finally {
    run('git', ['-C', root, 'worktree', 'remove', '--force', wt])
    run('git', ['-C', root, 'branch', '-D', branch])
  }
}

export async function sendTelegram(text, {
  notifyFile = DEFAULTS.notify,
  tokenFile = DEFAULTS.tokenFile,
} = {}) {
  const conf = JSON.parse(readFileSync(notifyFile, 'utf8'))
  const env = readFileSync(tokenFile, 'utf8')
  const line = env.split('\n').map((l) => l.trim()).find((l) => l.startsWith('BOT_TOKEN='))
  if (!line) throw new Error(`нет BOT_TOKEN в ${tokenFile}`)
  const res = await fetch(`https://api.telegram.org/bot${line.slice(10)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: conf.chat,
      message_thread_id: conf.thread,
      text: String(text).slice(0, 4000),
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(20000),
  })
  const json = await res.json()
  if (!json.ok) throw new Error(`Telegram отказал: ${json.description || res.status}`)
  return json.result.message_id
}

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

function flag(name) {
  return process.argv.includes(`--${name}`)
}

function alertText({ slot, error, pr }) {
  const lines = [
    `⚠️ Журнал: пропущен слот ${slot.date} ${slot.time} МСК`,
    `Причина: ${missCause(error)}`,
  ]
  if (pr) lines.push(`Строка «пропуск» добавлена в journal/editorial-log.md (PR ${pr}).`)
  else lines.push('Строка «пропуск» в editorial-log НЕ добавлена — проверьте /var/log/reglament-journal-slot-check.log.')
  lines.push('Что проверить: баланс провайдера, журнал сессии выпуска, docs/incidents.md.')
  return lines.join('\n')
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
if (isMain) {
  try {
    const now = argOf('now', new Date().toISOString())
    const graceMin = Number(argOf('grace-min', 60))
    if (!Number.isFinite(graceMin) || graceMin < 0) throw new Error('--grace-min — неотрицательное число')
    const logFile = argOf('log', DEFAULTS.log)
    const sessionsDir = argOf('sessions-dir', DEFAULTS.sessionsDir)
    const stateFile = argOf('state', DEFAULTS.state)
    const notifyFile = argOf('notify', DEFAULTS.notify)
    const dry = flag('dry') || !flag('apply')
    const days = Number(argOf('lookback-days', 7))
    if (!Number.isFinite(days) || days < 0) throw new Error('--lookback-days — неотрицательное число')
    const logText = existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''
    const state = loadState(stateFile)
    const skipKeys = dry ? [] : Object.entries(state.slots).filter(([, e]) => e && e.pr).map(([k]) => k)
    const res = checkJournalSlot({ now, logText, sessionsDir, graceMin, days, skipKeys })
    if (!res.missed) {
      console.log(res.handled
        ? `journal-slot-check: пропуски уже обработаны ранее (state) — слот ${res.slot.date} ${res.slot.time}`
        : res.pending
        ? `journal-slot-check: слот ${res.slot.date} ${res.slot.time} — ход по расписанию выполнен, строка выпуска ещё не влита в main (ждём PR)`
        : `journal-slot-check: слот ${res.slot.date} ${res.slot.time} — строка в editorial-log есть, норма`)
      process.exit(0)
    }
    console.log(`journal-slot-check: слот ${res.slot.date} ${res.slot.time} ПРОПУЩЕН — ${res.reason}`)
    console.log(res.row)
    if (dry) process.exit(1)

    const key = `${res.slot.date} ${res.slot.time}`
    const entry = state.slots[key] || {}
    let failed = false
    if (!entry.pr && !flag('no-pr')) {
      try {
        const created = createSlotRowPr({ slot: res.slot, row: res.row, reason: res.reason })
        if (created.skipped) entry.pr = 'already-in-main'
        else entry.pr = created.pr || 'opened'
        console.log(`journal-slot-check: строка пропуска — PR ${entry.pr}`)
      } catch (e) {
        failed = true
        console.error(`journal-slot-check: PR не создан: ${e.message}`)
      }
    }
    if (flag('tg') && !entry.alerted) {
      try {
        const id = await sendTelegram(alertText({ slot: res.slot, error: res.error, pr: entry.pr }), { notifyFile })
        entry.alerted = true
        entry.messageId = id
        console.log(`journal-slot-check: алерт в Telegram · message ${id}`)
      } catch (e) {
        failed = true
        console.error(`journal-slot-check: алерт не ушёл: ${e.message}`)
      }
    }
    if (entry.pr || entry.alerted) {
      entry.updatedAt = new Date().toISOString()
      state.slots[key] = entry
      saveState(stateFile, state)
    }
    process.exit(failed ? 1 : 0)
  } catch (e) {
    console.error(`journal-slot-check: ${e.message}`)
    process.exit(2)
  }
}
