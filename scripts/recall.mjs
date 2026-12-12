#!/usr/bin/env node
/**
 * @file scripts/recall.mjs
 * @role Выжимка истории сессий: «где мы это обсуждали». Распаковывает журналы
 *       DSH (~760 МБ), оставляет только реплики людей и агента — без вызовов
 *       инструментов и служебного контекста — и кладёт во временный файл вне
 *       репозитория. `--query` ищет по выжимке с IDF, `--stats` показывает объём.
 * @exports main, parseArgs, collectSessionFiles, extractReplies, buildCorpus,
 *          loadCorpus, queryCorpus, tokenize, scrub
 *
 * Зачем: штатный поиск по сессиям на нашем объёме не укладывается в 30 секунд,
 * а 757 МБ истории сжимаются до 3,3 МБ текста за 15 секунд. Решение и замер —
 * docs/decisions/0020-project-memory.md.
 *
 * Приватность: выжимка — копия разговоров, поэтому она живёт только в /tmp
 * (права 600), в репозиторий не пишется. Реплики с маркерами секретов
 * (password, token, cookie, bearer, api key) целиком не сохраняются, длинные
 * непрерывные строки маскируются.
 *
 * Использование:
 *   node scripts/recall.mjs --build [--out /tmp/recall/corpus.tsv] [--days N]
 *   node scripts/recall.mjs --query "куда мы девали restic"
 *   node scripts/recall.mjs --stats
 *
 * Код возврата: 0 — ок, 1 — нет выжимки/ничего не нашлось, 2 — аргументы.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'

process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0) })
import zlib from 'node:zlib'

const DEFAULT_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const DEFAULT_OUT = '/tmp/recall/corpus.tsv'

const STOP = new Set(`как что где почему кто куда когда зачем для про или это есть мы нас нам его ее их так уже было будет чтобы если но не на по в с к о у за из от до же ли бы тоже ещё еще надо можно нужно свой своя свои всё все чем чему через после при между которых который которые было была были`.split(/\s+/))
const SECRET_MARK = /(password|passwd|api[_-]?key|secret|bearer|authorization|cookie\s*[:=]|token\s*[:=])/i
const LONG_BLOB = /[A-Za-z0-9+/=_-]{28,}/g

export function parseArgs(argv) {
  const opts = { build: false, query: null, stats: false, home: DEFAULT_HOME, out: DEFAULT_OUT, days: 0, limit: 5, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--build') opts.build = true
    else if (a === '--stats') opts.stats = true
    else if (a === '--query') { opts.query = argv[i + 1] ?? ''; i++ }
    else if (a === '--home') opts.home = argv[++i] ?? opts.home
    else if (a === '--out') opts.out = argv[++i] ?? opts.out
    else if (a === '--days') opts.days = Number(argv[++i] ?? 0) || 0
    else if (a === '--limit') opts.limit = Number(argv[++i] ?? 5) || 5
    else if (a === '--help' || a === '-h') opts.help = true
    else return { error: `неизвестный аргумент: ${a}` }
  }
  if (!opts.build && !opts.stats && opts.query == null) return { error: 'нужен режим: --build, --query или --stats' }
  if (opts.query === '') return { error: '--query требует текст' }
  return opts
}

/** Один абзац в строку. */
export function scrub(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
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
    if (SECRET_MARK.test(one)) { dropped.secrets++; continue }
    const time = Number(ev.time || data.time || 0)
    const date = time ? new Date(time).toISOString().slice(0, 10) : ''
    if (since && date && date < since) continue
    kept.push({ date, session, role: ev.type === 'user/message' ? 'Q' : 'A', text: one.replace(LONG_BLOB, '«…»') })
  }
  return { kept, dropped }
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
    for (const r of kept) rows.push(`${r.date}\t${r.session}\t${r.role}\t${r.text.slice(0, 1200)}`)
  }
  const body = rows.join('\n')
  mkdirSync(dirname(out), { recursive: true, mode: 0o700 })
  writeFileSync(out, body, { mode: 0o600 })
  return { out, sessions: sessions.length, replies: rows.length, rawBytes: raw, bytes: Buffer.byteLength(body), dropped }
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
    if (score > 0) scored.push({ ...row, score, hits, at: low.indexOf(terms[0]) })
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
  if (opts.help) { print('см. шапку scripts/recall.mjs: --build, --query, --stats'); return 0 }

  if (opts.build) {
    const res = buildCorpus({ home: opts.home, out: opts.out, days: opts.days })
    print(`выжимка: ${res.replies} реплик из ${res.sessions} журналов · ${(res.bytes / 1048576).toFixed(1)} МБ из ${(res.rawBytes / 1048576).toFixed(0)} МБ · скрыто: секретов ${res.dropped.secrets}, служебного ${res.dropped.seeds}, инструментов ${res.dropped.tools}`)
    print(`файл: ${res.out} (права 600, вне репозитория)`)
    return 0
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
