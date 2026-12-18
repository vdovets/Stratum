#!/usr/bin/env node
/**
 * @file scripts/recall.mjs
 * @role Выжимка истории сессий: «где мы это обсуждали». Распаковывает журналы
 *       DSH (~760 МБ), оставляет только реплики людей и агента — без вызовов
 *       инструментов и служебного контекста — и кладёт в постоянный файл
 *       `.cache/recall/corpus.tsv` вне репозитория. `--query` ищет по выжимке с IDF, `--stats` показывает объём.
 * @exports main, parseArgs, collectSessionFiles, extractReplies, buildCorpus,
 *          loadCorpus, queryCorpus, tokenize, scrub, countBlocks, blocksReport
 *
 * Зачем: штатный поиск по сессиям на нашем объёме не укладывается в 30 секунд,
 * а 798 МБ распакованной истории сжимаются до 4,2 МБ текста за ~19 секунд.
 * Замер и решение — docs/recall.md, docs/decisions/0020-project-memory.md.
 *
 * Приватность: выжимка — копия разговоров, поэтому она лежит в `.cache/recall`
 * (права 600), в репозиторий не пишется. Реплики с маркерами секретов
 * (password, token, cookie, bearer, api key) целиком не сохраняются, длинные
 * непрерывные строки маскируются.
 *
 * Использование:
 *   node scripts/recall.mjs --build [--out .cache/recall/corpus.tsv] [--days N]
 *   node scripts/recall.mjs --query "куда мы девали restic"
 *   node scripts/recall.mjs --stats
 *   node scripts/recall.mjs --blocks [--session <часть id>]  # шаги и «Простыми словами»
 *
 * Код возврата: 0 — ок, 1 — нет выжимки/ничего не нашлось, 2 — аргументы.
 */
import { expectedBlocks, RATIO_STEPS } from './lib/blocks-threshold.mjs'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, basename, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0) })
import zlib from 'node:zlib'

const DEFAULT_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// Постоянный путь: .cache/recall в томе /workspace переживает рестарт DSH (17.12).
const DEFAULT_OUT = process.env.RECALL_OUT || join(ROOT, '.cache', 'recall', 'corpus.tsv')

const STOP = new Set(`как что где почему кто куда когда зачем для про или это есть мы нас нам его ее их так уже было будет чтобы если но не на по в с к о у за из от до же ли бы тоже ещё еще надо можно нужно свой своя свои всё все чем чему через после при между которых который которые было была были`.split(/\s+/))
const SECRET_MARK = /(password|passwd|api[_-]?key|secret|bearer|authorization|cookie|token|пароль|токен|секрет|ключ)/i
// Маски секретов: не выбрасываем реплику целиком (иначе пропадает тема), а прячем
// значение — присваивания, DSN с учётными данными, длинные непрерывные строки.
const ASSIGN = /((?:password|passwd|пароль|token|токен|secret|секрет|api[_-]?key|ключ)(?:\s+(?:приложения|доступа))?\s*[:=]?\s+)([^\s,;]{4,})/gi
const DSN = /[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@/gi
const LONG_BLOB = /[A-Za-z0-9+/=_-]{28,}/g

export function parseArgs(argv) {
  const opts = { build: false, query: null, stats: false, home: DEFAULT_HOME, out: DEFAULT_OUT, days: 0, limit: 5, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--build') opts.build = true
    else if (a === '--stats') opts.stats = true
    else if (a === '--blocks') opts.blocks = true
    else if (a === '--session') { opts.session = argv[++i] ?? '' }
    else if (a === '--query') { opts.query = argv[i + 1] ?? ''; i++ }
    else if (a === '--home') opts.home = argv[++i] ?? opts.home
    else if (a === '--out') opts.out = argv[++i] ?? opts.out
    else if (a === '--days') opts.days = Number(argv[++i] ?? 0) || 0
    else if (a === '--limit') opts.limit = Number(argv[++i] ?? 5) || 5
    else if (a === '--help' || a === '-h') opts.help = true
    else return { error: `неизвестный аргумент: ${a}` }
  }
  if (!opts.build && !opts.stats && !opts.blocks && opts.query == null) return { error: 'нужен режим: --build, --query, --stats или --blocks' }
  if (opts.query === '') return { error: '--query требует текст' }
  return opts
}

/** Один абзац в строку. */
export function scrub(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

/**
 * Маскирование секретов: значение после маркера, DSN с учётными данными,
 * длинные непрерывные строки. Возвращает текст и признак, что что-то скрыли.
 */
export function redact(text) {
  let out = String(text || '')
  let redacted = false
  out = out.replace(DSN, () => { redacted = true; return '<dsn>@' })
  out = out.replace(ASSIGN, (m, head) => { redacted = true; return head + '«скрыто»' })
  out = out.replace(LONG_BLOB, (m) => { redacted = true; return '«…»' })
  return { text: out, redacted }
}

/** Все журналы сессий под ~/.dsh/sessions. */
export function collectSessionFiles(home = DEFAULT_HOME) {
  const root = join(home, 'sessions')
  const out = []
  if (!existsSync(root)) return out
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/session.*\.jsonl(\.zstd)?$/.test(e.name)) out.push(p)
    }
  }
  walk(root)
  return out.sort()
}

function readJournal(file) {
  const buf = readFileSync(file)
  const text = /\.zstd$/.test(file) ? zlib.zstdDecompressSync(buf).toString('utf8') : buf.toString('utf8')
  return { lines: text.split('\n').filter(Boolean), bytes: text.length }
}

function replyText(data) {
  const blocks = data.content ?? data.message?.content
  if (!Array.isArray(blocks)) return ''
  return blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
}

const isSeed = (s) => s.length > 6000
  || s.includes('Instructions from:')
  || s.includes('available_skills')
  || s.includes('The following skills')
  || s.trimStart().startsWith('# AGENTS.md')

/**
 * Реплики одного журнала: дата, сессия, роль (Q — человек, A — агент), текст.
 * Инструменты, результаты и служебный контекст отбрасываются; реплики с
 * маркерами секретов не сохраняются вовсе.
 */
export function extractReplies(rawText, { session = '', since = 0 } = {}) {
  const kept = []
  const dropped = { tools: 0, seeds: 0, secrets: 0 }
  for (const line of String(rawText).split('\n')) {
    if (!line) continue
    let ev
    try { ev = JSON.parse(line) } catch { continue }
    if (ev.type !== 'user/message' && ev.type !== 'assistant/message') { dropped.tools++; continue }
    const data = ev.data || {}
    const text = replyText(data)
    if (!text.trim()) { dropped.tools++; continue }
    const one = scrub(text)
    if (!one) continue
    if (isSeed(one)) { dropped.seeds++; continue }
    const masked = redact(one)
    if (masked.redacted) dropped.secrets++
    const time = Number(ev.time || data.time || 0)
    const date = time ? new Date(time).toISOString().slice(0, 10) : ''
    if (since && date && date < since) continue
    kept.push({ date, session, role: ev.type === 'user/message' ? 'Q' : 'A', text: masked.text })
  }
  return { kept, dropped }
}

/**
 * Метрики одной сессии по журналу: шаги, реплики человека и строки
 * «Простыми словами» в ответах агента.
 *
 * Зачем: класс «длинная сессия без строки для владельца» повторялся 13 раз
 * (S-2026-12-0004…0073), правило есть, а проверки нет. Карточку пишут руками,
 * журнал — нет: считаем по нему.
 */
export const SUMMARY_LINES = {
  plain: /^\s*(?:[-*]\s*)?Простыми словами:/m,
  noAi: /^\s*(?:[-*]\s*)?Без ИИ:/m,
}

/** Чего не хватает в видимой реплике-итоге: «Простыми словами» и/или «Без ИИ». */
export function replyMissing(text) {
  const missing = []
  if (!SUMMARY_LINES.plain.test(String(text || ''))) missing.push('Простыми словами')
  if (!SUMMARY_LINES.noAi.test(String(text || ''))) missing.push('Без ИИ')
  return missing
}

/** Односложное подтверждение (например, «ок» на архив) — не реплика-итог блока. */
export function isTrivialReply(text) {
  return /^\s*(ок|ok)[.!]?\s*$/i.test(String(text || ''))
}

/**
 * Метрики одной сессии по журналу: шаги, реплики, строки «Простыми словами»
 * и проверка каждой видимой реплики-итога (последняя текстовая реплика хода):
 * в ней должны быть обе строки — «Простыми словами:» и «Без ИИ:».
 */
export function countBlocks(rawText) {
  let steps = 0
  let replies = 0
  let blocks = 0
  let currentTurn = 0
  const lastReply = new Map()
  for (const line of String(rawText).split('\n')) {
    if (!line) continue
    let ev
    try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'step/start') { steps++; continue }
    if (ev.type === 'turn/start') { currentTurn = ev.data?.turn ?? currentTurn; continue }
    if (ev.type === 'turn/end') {
      const t = ev.data?.turn ?? currentTurn
      // Прерванный/упавший ход не даёт видимой реплики-итога: его текст — черновик шага.
      if (ev.data?.reason?.kind !== 'completed') lastReply.delete(t)
      continue
    }
    if (ev.type !== 'user/message' && ev.type !== 'assistant/message') continue
    const text = replyText(ev.data || {})
    if (!text.trim()) continue
    if (ev.type === 'user/message') { replies++; continue }
    blocks += (text.match(/^\s*(?:[-*]\s*)?Простыми словами:/gm) ?? []).length
    const turn = ev.data?.turn ?? currentTurn
    if (isTrivialReply(text)) { lastReply.delete(turn); continue }
    lastReply.set(turn, { turn, seq: ev.seq, missing: replyMissing(text) })
  }
  const visibleReplies = lastReply.size
  const unchecked = [...lastReply.values()]
    .filter((r) => r.missing.length)
    .map(({ turn, seq, missing }) => ({ turn, seq, missing }))
  return { steps, replies, blocks, visibleReplies, unchecked }
}

/** Метрики по журналу сессии: указанной частью id или последней по времени. */
export function blocksReport({ home = DEFAULT_HOME, session = '', files = null } = {}) {
  const all = files ?? collectSessionFiles(home)
  const pick = session
    ? all.find((file) => file.includes(session))
    : [...all].sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
  if (!pick) return null
  const journal = readJournal(pick)
  return { file: pick, ...countBlocks(journal.lines.join('\n')) }
}

/** Сборка выжимки: журналы → TSV вне репозитория (600). */
export function buildCorpus({ home = DEFAULT_HOME, out = DEFAULT_OUT, days = 0, files = null } = {}) {
  const since = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : 0
  const sessions = files ?? collectSessionFiles(home)
  const rows = []
  let raw = 0
  const dropped = { tools: 0, seeds: 0, secrets: 0 }
  for (const file of sessions) {
    let journal
    try { journal = readJournal(file) } catch { continue }
    raw += journal.bytes
    const lines = journal.lines
    const session = basename(dirname(file))
    const { kept, dropped: d } = extractReplies(lines.join('\n'), { session, since })
    dropped.tools += d.tools; dropped.seeds += d.seeds; dropped.secrets += d.secrets
    for (const r of kept) rows.push(`${r.date}\t${r.session}\t${r.role}\t${r.text.slice(0, 8000)}`)
  }
  const body = rows.join('\n')
  mkdirSync(dirname(out), { recursive: true, mode: 0o700 })
  writeFileSync(out, body, { mode: 0o600 })
  return { out, sessions: sessions.length, replies: rows.length, rawBytes: raw, bytes: Buffer.byteLength(body), dropped }
}

/**
 * Выжимка не должна протухать: если файла нет или он старше суток, собираем сами.
 * Так «одна команда» остаётся одной командой и после рестарта контейнера.
 */
export function ensureCorpus({ home = DEFAULT_HOME, out = DEFAULT_OUT, maxAgeHours = 24 } = {}) {
  const fresh = existsSync(out) && (Date.now() - statSync(out).mtimeMs) < maxAgeHours * 3600 * 1000
  if (fresh) return { built: false }
  const res = buildCorpus({ home, out })
  return { built: true, ...res }
}

export function loadCorpus(out = DEFAULT_OUT) {
  if (!existsSync(out)) return null
  const lines = readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => {
    const [date = '', session = '', role = '', text = ''] = l.split('\t')
    return { date, session, role, text }
  })
  return lines
}

/** Термы запроса: без стоп-слов, длина ≥ 4. */
export function tokenize(text) {
  return String(text || '').toLowerCase().replace(/[^а-яёa-z0-9\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP.has(w))
}

/** Поиск по выжимке: редкое слово весит больше (IDF), совпадение — по началу слова. */
export function queryCorpus(rows, phrase, { limit = 5 } = {}) {
  const terms = tokenize(phrase)
  if (!terms.length || !rows.length) return []
  const df = new Map()
  for (const term of terms) df.set(term, rows.reduce((n, r) => n + (r.text.toLowerCase().includes(term) ? 1 : 0), 0))
  const weight = (term) => Math.log(1 + rows.length / (1 + (df.get(term) ?? 1)))
  const scored = []
  for (const row of rows) {
    const low = row.text.toLowerCase()
    let score = 0
    let hits = 0
    for (const term of terms) {
      const at = low.indexOf(term)
      if (at < 0) continue
      hits++
      score += weight(term) * (1 + Math.min(2, low.split(term).length - 2))
    }
    if (score > 0) {
      const at = terms.map((t) => low.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0
      scored.push({ ...row, score, hits, at })
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit)
}

/** Сниппет вокруг совпадения; если в нём маркер секрета — не показываем текст. */
export function snippet(row, width = 150) {
  const at = Math.max(0, row.at ?? 0)
  const start = Math.max(0, at - 40)
  const text = row.text.slice(start, start + width)
  if (SECRET_MARK.test(text)) return '[фрагмент скрыт: маркер секрета]'
  return `${start > 0 ? '…' : ''}${text}${row.text.length > start + width ? '…' : ''}`
}

function print(text) { process.stdout.write(`${text}\n`) }

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.error) { print(`ошибка: ${opts.error}`); return 2 }
  if (opts.help) { print('см. шапку scripts/recall.mjs: --build, --query, --stats, --blocks'); return 0 }

  if (opts.build) {
    const res = buildCorpus({ home: opts.home, out: opts.out, days: opts.days })
    print(`выжимка: ${res.replies} реплик из ${res.sessions} журналов · ${(res.bytes / 1048576).toFixed(1)} МБ из ${(res.rawBytes / 1048576).toFixed(0)} МБ · скрыто: секретов ${res.dropped.secrets}, служебного ${res.dropped.seeds}, инструментов ${res.dropped.tools}`)
    print(`файл: ${res.out} (права 600, вне git)` )
    return 0
  }

  if (opts.blocks) {
    const report = blocksReport({ home: opts.home, session: opts.session })
    if (!report) { print('журналов сессий нет'); return 1 }
    print(`сессия ${basename(dirname(report.file))}: шагов ${report.steps}, реплик ${report.replies}, видимых реплик-итогов ${report.visibleReplies ?? 0}, строк «Простыми словами» ${report.blocks}, без полной пары ${report.unchecked?.length ?? 0}`)
    if (report.unchecked?.length) {
      for (const r of report.unchecked.slice(0, 5)) print(`нарушение: ход ${r.turn} — нет ${r.missing.map((m) => `«${m}»`).join(' и ')}`)
      if (report.unchecked.length > 5) print(`… ещё ${report.unchecked.length - 5}`)
      print('правило R-27: в каждой видимой реплике-итоге — строки «Простыми словами:» и «Без ИИ:»')
      return 1
    }
    return 0
  }

  if (!opts.build) {
    const fresh = ensureCorpus({ home: opts.home, out: opts.out })
    if (fresh.built) print(`выжимка обновлена: ${fresh.replies} реплик из ${fresh.sessions} журналов (${(fresh.bytes / 1048576).toFixed(1)} МБ)`)
  }
  const rows = loadCorpus(opts.out)
  if (!rows) { print(`нет выжимки: ${opts.out} (соберите --build)`); return 1 }

  if (opts.stats) {
    const dates = rows.map((r) => r.date).filter(Boolean).sort()
    const sessions = new Set(rows.map((r) => r.session)).size
    print(`реплик: ${rows.length} · сессий: ${sessions} · ${dates[0] || '—'} … ${dates.at(-1) || '—'}`)
    return 0
  }

  const hits = queryCorpus(rows, opts.query, { limit: opts.limit })
  if (!hits.length) { print('ничего не нашлось'); return 1 }
  for (const h of hits) print(`${h.date} · ${h.session} · ${h.role === 'Q' ? 'вопрос' : 'ответ'} · термов ${h.hits}\n  ${snippet(h)}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
