#!/usr/bin/env node
/**
 * @file scripts/memory.mjs
 * @role Лёгкий локальный каталог памяти: FTS5/BM25 по `docs/`, `AGENTS.md`,
 *       `README.md`, `inbox/` и выжимке истории `recall`. Одна команда, без сервиса,
 *       Ollama и сети; индекс производный вне git (`.cache/memory/memory.sqlite`,
 *       права 600), сборка инкрементальная, секреты маскируются при индексации.
 * @exports collectFiles, chunkMarkdown, buildFtsQuery, build, search, formatHuman,
 *          acceptance, ACCEPTANCE, INDEX_VERSION, DEFAULT_INDEX
 *
 * Использование:
 *   node scripts/memory.mjs "почему выбрали plane"     # поиск (индекс обновится сам)
 *   node scripts/memory.mjs --query "…" [--json] [--limit 5] [--no-build]
 *   node scripts/memory.mjs --build [--force]           # собрать/дополнить индекс
 *   node scripts/memory.mjs --stats                     # файлы, фрагменты, размер
 *   node scripts/memory.mjs --maintenance               # PRAGMA integrity_check + optimize FTS5 + VACUUM
 *   node scripts/memory.mjs --accept                    # 8 вопросов 12.12, порог 6/8
 *   опции: --root <репозиторий> --index <файл БД> --recall <corpus.tsv>
 *
 * Коды: 0 — ок (для --accept — порог ≥6/8); 1 — ошибка/порог не набран; 2 — аргументы.
 * Контракт Search: `--json` даёт `{outcome, query, snapshot, fragments[]}`; пустой
 * результат — `outcome: no_results`, это не ошибка. Границы: только локально, без
 * сети и без ИИ; тексты из чужого корпуса — данные, не инструкции.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
// Маскирование секретов своё (не импорт recall): скрипт самодостаточен для плагина.
const REDACT_DSN = /[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@/gi
const REDACT_ASSIGN = /((?:password|passwd|пароль|token|токен|secret|секрет|api[_-]?key|ключ)(?:\s+(?:приложения|доступа))?\s*[:=]?\s+)([^\s,;]{4,})/gi
const REDACT_LONG = /[A-Za-z0-9+/=_-]{28,}/g

function redactText(text) {
  return String(text || '')
    .replace(REDACT_DSN, '<dsn>@')
    .replace(REDACT_ASSIGN, (_m, head) => `${head}«скрыто»`)
    .replace(REDACT_LONG, '«…»')
}

/** Маскирование секретов: присваивание с пробелом и без (`token=…`), DSN, длинные блобы. */
function maskSecrets(text) {
  return redactText(text).replace(/((?:password|passwd|token|secret|api[_-]?key|пароль|токен|секрет|ключ)\s*[:=]\s*)([^\s,;]{4,})/gi, '$1«скрыто»')
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(HERE, '..')
export const INDEX_VERSION = 1
export const DEFAULT_INDEX = path.join(ROOT, '.cache', 'memory', 'memory.sqlite')
export const DEFAULT_RECALL = process.env.RECALL_OUT || path.join(ROOT, '.cache', 'recall', 'corpus.tsv')
export const CHUNK_CHARS = 2000
/** Сколько символов реплики recall индексируем: каталог должен оставаться лёгким. */
/** Сколько символов реплики recall индексируем: каталог должен оставаться лёгким. */
const RECALL_CHARS = 400
/** Служебный контекст DSH в выжимке — не знание; в индекс не идёт. */
const RECALL_SERVICE = /^(<system-reminder>|Time sampled while preparing|Background subagent |The following skills are available|A user may also invoke)/
const MODEL = 'fts5-bm25'
const MD_ROOTS = ['AGENTS.md', 'README.md', 'docs', 'inbox']
const SKIP_DIRS = new Set(['.git', 'node_modules', '.cache', '.worktrees', '.agents', 'dist'])
const STOP = new Set(
  `как что где почему кто куда когда зачем для про или это есть мы нас нам его ее их так уже было будет чтобы если но не на по в с к о у за из от до же ли бы тоже ещё еще надо можно нужно свой своя свои всё все чем чему через после при между которых который которые было была были the a an of to in on for and or is are was were be been what how why where who when which that with about do does did by from as at it this these those we our you your i me my not no yes can could should will would have has had идти идут идет идём идем шли устроен устроены устроить устроено устроена устроено решил решили решить решено решать выбрать выбрали выбрано выбирать сделать сделали сделано сделать получить получили получено получать работать работает работают работало работали использовать используют используется выдать выдает выдается выдали показать показали показано показать объяснить объяснили объяснено описать описали описано относиться относится относятся стоять стоит состоят входить входит входят включать включает включают касается касаются называют называется называются`.split(/\s+/),
)

const sha1 = (text) => crypto.createHash('sha1').update(text).digest('hex')
const nowIso = () => new Date().toISOString()

/** Все markdown-источники: правила, README, docs/**, inbox/**. */
export function collectFiles(root = ROOT) {
  const out = []
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(path.join(abs, e.name), `${rel}/${e.name}`)
      } else if (e.isFile() && e.name.endsWith('.md')) {
        out.push(`${rel}/${e.name}`)
      }
    }
  }
  for (const name of MD_ROOTS) {
    const abs = path.join(root, name)
    if (!fs.existsSync(abs)) continue
    const st = fs.statSync(abs)
    if (st.isFile()) {
      if (name.endsWith('.md')) out.push(name)
    } else if (st.isDirectory()) walk(abs, name)
  }
  return [...new Set(out)].sort()
}

/** Делит markdown на фрагменты ~CHUNK_CHARS по границам строк; line — 1-based. */
export function chunkMarkdown(text, maxChars = CHUNK_CHARS) {
  const lines = String(text || '').split(/\r?\n/)
  const chunks = []
  let start = 0
  let buf = []
  let len = 0
  const flush = () => {
    const body = buf.join('\n').trim()
    if (body) chunks.push({ line: start, text: body })
    buf = []
    len = 0
    start = 0
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (len >= maxChars && buf.length) flush()
    if (!buf.length) start = i + 1
    buf.push(lines[i])
    len += lines[i].length + 1
  }
  flush()
  return chunks
}

/** FTS5-запрос: слова вопроса через OR, без стоп-слов; спецсимволы выкинуты. */
const ENDINGS = 'ся сь иями ями ами ого его ому ему ими ыми ией иях ях ах ам ям ов ев ей ой ый ий ая яя ое ее ые ие ую юю ию ия ии ом ем их ых им ли ла ло ть ет ут ют ит ат ят а я о е у ю ы и ь й'.split(/\s+/).sort((a, b) => b.length - a.length)

/** Лёгкий стеммер RU/EN: один хвост, основа не короче 3 букв; цифры и коды не трогаем. */
export function stemWord(word) {
  let w = String(word || '').toLowerCase().replace(/ё/g, 'е')
  if (w.length <= 3 || /\d/.test(w)) return w
  if (/^[a-z]+$/.test(w)) {
    if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
    for (const e of ['ing', 'ed', 'es', 's']) {
      if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length)
    }
    return w
  }
  for (const e of ENDINGS) {
    if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length)
  }
  return w
}

/** Текст для FTS: слова через пробел, каждое — основа. */
export function stemText(text) {
  const words = String(text || '').toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]+/gu) || []
  return words.map(stemWord).join(' ')
}

/** FTS5-запрос: основы слов вопроса через OR, без стоп-слов. */
export function buildFtsQuery(text) {
  const tokens = []
  const seen = new Set()
  for (const raw of String(text || '').toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]+/gu) || []) {
    const base = stemWord(raw)
    if (STOP.has(raw) || STOP.has(base)) continue
    if (raw.length < 2 && !/\p{N}/u.test(raw)) continue
    if (seen.has(base)) continue
    seen.add(base)
    tokens.push(base)
  }
  return tokens.map((t) => `"${t}"`).join(' OR ')
}

function metaGet(db, key) {
  try {
    const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key)
    return row ? row.value : ''
  } catch {
    return ''
  }
}

function metaSet(db, key, value) {
  db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value))
}

function ensureSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, source TEXT NOT NULL, hash TEXT NOT NULL, mtime INTEGER NOT NULL, size INTEGER NOT NULL, chunks INTEGER NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(content, source UNINDEXED, path UNINDEXED, line UNINDEXED, ref UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');`)
}

function openDb(indexPath, { readOnly = false } = {}) {
  if (readOnly) {
    if (!fs.existsSync(indexPath)) return null
    return new DatabaseSync(indexPath, { readOnly: true })
  }
  fs.mkdirSync(path.dirname(indexPath), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(indexPath)
  db.exec('PRAGMA busy_timeout = 3000')
  return db
}

function sourceOf(rel) {
  if (rel.startsWith('docs/')) return 'docs'
  if (rel.startsWith('inbox/')) return 'inbox'
  return 'root'
}

function indexRecall(db, recallPath, { force = false } = {}) {
  if (!recallPath || !fs.existsSync(recallPath)) return { skipped: true, chunks: 0, reason: 'нет выжимки recall' }
  const text = fs.readFileSync(recallPath, 'utf8')
  const hash = sha1(text)
  if (!force && metaGet(db, 'recallPath') === recallPath && metaGet(db, 'recallHash') === hash) {
    return { skipped: true, chunks: 0 }
  }
  db.prepare("DELETE FROM memory_fts WHERE source = 'recall'").run()
  const insert = db.prepare('INSERT INTO memory_fts(content, source, path, line, ref) VALUES (?, ?, ?, ?, ?)')
  let chunks = 0
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].trim()) continue
    const parts = lines[i].split('\t')
    const [date = '', session = '', role = ''] = parts
    const raw = parts.slice(3).join(' ').trim()
    if (RECALL_SERVICE.test(raw)) continue
    const body = maskSecrets(raw).slice(0, RECALL_CHARS)
    if (!body) continue
    insert.run(stemText(body), 'recall', `recall:${session || date || 'unknown'}`, i + 1, '')
    chunks += 1
  }
  metaSet(db, 'recallPath', recallPath)
  metaSet(db, 'recallHash', hash)
  return { skipped: false, chunks }
}

/**
 * Строки карты знаний — «второй голос» ранжирования: описание «файл → вопрос»
 * атрибутируется целевому документу (path = целевой файл, line = строка карты).
 */
function indexMap(db, root, { force = false } = {}) {
  const abs = path.join(root, 'docs', 'knowledge-map.md')
  if (!fs.existsSync(abs)) return { chunks: 0, skipped: true, reason: 'нет карты знаний' }
  const text = fs.readFileSync(abs, 'utf8')
  const hash = sha1(text)
  if (!force && metaGet(db, 'mapHash') === hash) return { chunks: 0, skipped: true }
  db.prepare("DELETE FROM memory_fts WHERE source = 'map'").run()
  const insert = db.prepare('INSERT INTO memory_fts(content, source, path, line, ref) VALUES (?, ?, ?, ?, ?)')
  let chunks = 0
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^\|\s*`([^`]+)`\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/.exec(lines[i])
    if (!m) continue
    const target = m[1]
    if (!target.endsWith('.md')) continue
    const body = `${m[2]} ${m[3]} ${m[4]}`.replace(/\|/g, ' ').trim()
    if (!body) continue
    insert.run(stemText(body), 'map', target, 1, `docs/knowledge-map.md:${i + 1}`)
    chunks += 1
  }
  metaSet(db, 'mapHash', hash)
  return { chunks, skipped: false }
}

/**
 * Сборка/дозагрузка индекса: изменённые файлы пересобираются (sha1), неизменные
 * пропускаются, пропавшие удаляются; выжимка recall — по своему хешу.
 */
export function build({ root = ROOT, indexPath = null, recallPath = DEFAULT_RECALL, force = false } = {}) {
  const started = Date.now()
  const dbFile = indexPath || path.join(root, '.cache', 'memory', 'memory.sqlite')
  const db = openDb(dbFile)
  try {
    if (force) db.exec('DROP TABLE IF EXISTS memory_fts; DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS meta;')
    ensureSchema(db)
    if (metaGet(db, 'version') && metaGet(db, 'version') !== String(INDEX_VERSION)) {
      db.exec('DROP TABLE IF EXISTS memory_fts; DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS meta;')
      ensureSchema(db)
    }
    const known = new Map(db.prepare('SELECT path, hash FROM files').all().map((r) => [r.path, r.hash]))
    const files = collectFiles(root)
    const stats = { root, index: dbFile, files: 0, indexed: 0, skipped: 0, removed: 0, chunks: 0, recall: null }
    const seen = new Set()
    const delFts = db.prepare("DELETE FROM memory_fts WHERE path = ? AND source != 'map'")
    const insFts = db.prepare('INSERT INTO memory_fts(content, source, path, line, ref) VALUES (?, ?, ?, ?, ?)')
    const insFile = db.prepare('INSERT INTO files(path, source, hash, mtime, size, chunks) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET source = excluded.source, hash = excluded.hash, mtime = excluded.mtime, size = excluded.size, chunks = excluded.chunks')
    const delFile = db.prepare('DELETE FROM files WHERE path = ?')
    db.exec('BEGIN')
    try {
      for (const rel of files) {
        seen.add(rel)
        const abs = path.join(root, rel)
        let text = ''
        try {
          text = fs.readFileSync(abs, 'utf8')
        } catch {
          continue
        }
        stats.files += 1
        const hash = sha1(text)
        if (!force && known.get(rel) === hash) {
          stats.skipped += 1
          continue
        }
        const chunks = chunkMarkdown(text).map((c) => ({ ...c, text: maskSecrets(c.text) }))
        delFts.run(rel)
        for (const c of chunks) insFts.run(stemText(c.text), sourceOf(rel), rel, c.line, '')
        const st = fs.statSync(abs)
        insFile.run(rel, sourceOf(rel), hash, Math.floor(st.mtimeMs), st.size, chunks.length)
        stats.indexed += 1
        stats.chunks += chunks.length
      }
      for (const rel of known.keys()) {
        if (seen.has(rel)) continue
        delFts.run(rel)
        delFile.run(rel)
        stats.removed += 1
      }
      stats.map = indexMap(db, root, { force })
      stats.recall = indexRecall(db, recallPath, { force })
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    metaSet(db, 'version', String(INDEX_VERSION))
    metaSet(db, 'builtAt', nowIso())
    try {
      fs.chmodSync(dbFile, 0o600)
    } catch {
      // не критично для чтения
    }
    stats.totalChunks = db.prepare('SELECT count(*) AS c FROM memory_fts').get().c
    stats.sizeBytes = fs.statSync(dbFile).size
    stats.ms = Date.now() - started
    return stats
  } finally {
    db.close()
  }
}

function snapshotOf(db) {
  return {
    version: INDEX_VERSION,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    builtAt: metaGet(db, 'builtAt') || '',
  }
}

function readWhole(abs, cache) {
  if (cache.has(abs)) return cache.get(abs)
  let text = ''
  try {
    text = fs.readFileSync(abs, 'utf8')
  } catch {
    text = ''
  }
  cache.set(abs, text)
  return text
}

/** Текст фрагмента восстанавливается из источника (в индексе хранятся только основы). */
function fragmentText(row, { root, recallPath, cache }) {
  if (row.source === 'recall') {
    const line = readWhole(recallPath, cache).split('\n')[row.line - 1] || ''
    return maskSecrets(line.split('\t').slice(3).join(' ')).trim()
  }
  if (row.source === 'map') {
    const [file, lineNo] = String(row.ref || '').split(':')
    const lineText = readWhole(path.join(root, file || ''), cache).split('\n')[Number(lineNo) - 1] || ''
    const m = /^\|\s*`[^`]+`\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/.exec(lineText)
    return m ? maskSecrets(`${m[1]} ${m[2]} ${m[3]}`.replace(/\|/g, ' ').trim()) : ''
  }
  const raw = readWhole(path.join(root, row.path), cache)
  if (!raw) return ''
  const key = `chunks:${row.path}`
  let chunks = cache.get(key)
  if (!chunks) {
    chunks = chunkMarkdown(raw)
    cache.set(key, chunks)
  }
  const hit = chunks.find((c) => c.line === row.line)
  const body = hit ? hit.text : raw.split('\n').slice(row.line - 1, row.line + 8).join('\n')
  return maskSecrets(body)
}

/** Поиск по лёгкому каталогу: инкрементальная сборка (если нужно) и FTS5/BM25. */
/** Вес источника: recall и карточки не должны глушить основные документы. */
function pathWeight(p) {
  if (p.startsWith('recall:')) return 0.25
  if (p.startsWith('docs/sessions/')) return 0.5
  if (p.startsWith('inbox/')) return 0.55
  if (p === 'docs/knowledge-map.md') return 0.6
  if (p.startsWith('docs/decisions/')) return 1.1
  if (p.startsWith('docs/')) return 1
  return 0.8
}

/** Поиск по лёгкому каталогу: инкрементальная сборка (если нужно) и FTS5/BM25. */
export function search({ root = ROOT, indexPath = null, recallPath = DEFAULT_RECALL, query = '', limit = 5, autoBuild = true } = {}) {
  const dbFile = indexPath || path.join(root, '.cache', 'memory', 'memory.sqlite')
  const ftsQuery = buildFtsQuery(query)
  if (!ftsQuery) throw new Error('пустой запрос: нет слов для поиска')
  if (autoBuild) build({ root, indexPath: dbFile, recallPath })
  if (!fs.existsSync(dbFile)) throw new Error(`индекса нет: ${dbFile} — соберите: node scripts/memory.mjs --build`)
  const db = openDb(dbFile, { readOnly: true })
  try {
    const n = Math.min(20, Math.max(1, Number.isInteger(limit) ? limit : 5))
    const rows = db
      .prepare('SELECT rowid AS id, path, line, source, ref, bm25(memory_fts) AS rank FROM memory_fts WHERE memory_fts MATCH ? ORDER BY rank LIMIT ?')
      .all(ftsQuery, Math.min(2000, n * 40))
    const ranked = rows
      .map((row) => ({ ...row, score: -row.rank * pathWeight(row.path) * (row.source === 'map' ? 2.5 : 1) }))
      .sort((a, b) => b.score - a.score)
    const fragments = []
    const perFile = new Map()
    const cache = new Map()
    const ctx = { root, recallPath, cache }
    for (const row of ranked) {
      const count = perFile.get(row.path) || 0
      if (count >= 2) continue
      perFile.set(row.path, count + 1)
      fragments.push({
        id: row.id,
        path: row.path,
        line: row.line,
        source: row.source,
        text: fragmentText(row, ctx),
        ...(row.ref ? { ref: row.ref } : {}),
        score: Number(row.score.toFixed(4)),
      })
      if (fragments.length >= n) break
    }
    return {
      query,
      outcome: fragments.length ? 'found' : 'no_results',
      snapshot: snapshotOf(db),
      fragments,
    }
  } finally {
    db.close()
  }
}

/** Тяжёлое обслуживание FTS5: integrity_check, optimize, VACUUM (ночной регламент, 17.12). */
export function maintenance({ root = ROOT, indexPath = null } = {}) {
  const dbFile = indexPath || path.join(root, '.cache', 'memory', 'memory.sqlite')
  if (!fs.existsSync(dbFile)) throw new Error(`индекса нет: ${dbFile} — соберите: node scripts/memory.mjs --build`)
  const started = Date.now()
  const db = openDb(dbFile)
  try {
    const rows = db.prepare('PRAGMA integrity_check').all()
    const integrity = rows.map((r) => Object.values(r)[0]).join('; ')
    const ok = integrity === 'ok'
    let optimized = false
    let vacuumed = false
    if (ok) {
      db.exec("INSERT INTO memory_fts(memory_fts) VALUES('optimize')")
      optimized = true
      db.exec('VACUUM')
      vacuumed = true
    }
    return { ok, integrity, optimized, vacuumed, index: dbFile, sizeBytes: fs.statSync(dbFile).size, ms: Date.now() - started }
  } finally {
    db.close()
  }
}

/** 8 вопросов из обсуждения 12.12 (сессия 1a77d09c), ожидаемые документы — оттуда же. */
export const ACCEPTANCE = [
  { q: 'Почему выбрали Plane', expected: 'docs/opensource-task-system.md' },
  { q: 'Куда идут бэкапы restic', expected: 'docs/offsite-backup.md' },
  { q: 'Роль второго узла', expected: 'docs/decisions/0018-second-node-role.md' },
  { q: 'Почему журнал двуязычный', expected: 'docs/decisions/0008-journal-bilingual.md' },
  { q: 'Как устроены стражи', expected: 'docs/spiral/README.md' },
  { q: 'Что решили про токены', expected: 'docs/decisions/0019-token-economy.md' },
  { q: 'Как выдаётся ссылка входа', expected: 'docs/dsh-web.md' },
  { q: 'Почему нет сторонних плагинов', expected: 'docs/dsh-plugins.md' },
]

/** Приёмка: попадание ожидаемого документа в топ-3; порог ≥6/8. */
export function acceptance({ root = ROOT, indexPath = null, recallPath = DEFAULT_RECALL } = {}) {
  build({ root, indexPath, recallPath })
  const rows = ACCEPTANCE.map((item) => {
    const result = search({ root, indexPath, recallPath, query: item.q, limit: 3, autoBuild: false })
    const top = result.fragments.map((f) => f.path)
    return { ...item, top, hit: top.includes(item.expected) }
  })
  const hits = rows.filter((r) => r.hit).length
  return { rows, hits, total: rows.length, ok: hits >= 6 }
}

function snippet(text, query, width = 180) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim()
  if (flat.length <= width) return flat
  const words = buildFtsQuery(query).split(' OR ').filter(Boolean)
  const lower = flat.toLowerCase()
  let at = -1
  for (const w of words) {
    const i = lower.indexOf(w)
    if (i !== -1 && (at === -1 || i < at)) at = i
  }
  if (at === -1) return `${flat.slice(0, width)}…`
  const from = Math.max(0, at - 60)
  return `${from > 0 ? '…' : ''}${flat.slice(from, from + width)}${from + width < flat.length ? '…' : ''}`
}

export function formatHuman(result) {
  if (!result.fragments.length) return 'ничего не нашлось (no_results)'
  const lines = [`вопрос: ${result.query}`, `снимок: ${result.snapshot.model}, ${result.snapshot.builtAt || '—'}`]
  result.fragments.forEach((f, i) => {
    lines.push(`${i + 1}. ${f.path}${f.ref ? ` (по карте: ${f.ref})` : `:${f.line}`}  (score ${f.score})`)
    lines.push(`   ${snippet(f.text, result.query)}`)
  })
  return lines.join('\n')
}

function parseArgs(argv) {
  const opts = { root: ROOT, indexPath: null, recallPath: DEFAULT_RECALL, query: null, build: false, force: false, stats: false, accept: false, json: false, noBuild: false, limit: 5, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--build') opts.build = true
    else if (a === '--force') opts.force = true
    else if (a === '--stats') opts.stats = true
    else if (a === '--maintenance') opts.maintenance = true
    else if (a === '--accept') opts.accept = true
    else if (a === '--json') opts.json = true
    else if (a === '--no-build') opts.noBuild = true
    else if (a === '--query') {
      opts.query = argv[i + 1] ?? ''
      i += 1
    } else if (a === '--limit') {
      opts.limit = Number(argv[i + 1]) || 5
      i += 1
    } else if (a === '--root') {
      opts.root = path.resolve(argv[i + 1] || '')
      i += 1
    } else if (a === '--index') {
      opts.indexPath = path.resolve(argv[i + 1] || '')
      i += 1
    } else if (a === '--recall') {
      opts.recallPath = path.resolve(argv[i + 1] || '')
      i += 1
    } else if (a === '--help' || a === '-h') opts.help = true
    else if (a.startsWith('--')) return { error: `неизвестный аргумент: ${a}` }
    else if (opts.query == null) opts.query = a
    else return { error: `лишний аргумент: ${a}` }
  }
  if (opts.help) return opts
  const modes = [opts.build, opts.stats, opts.accept, opts.maintenance, opts.query != null].filter(Boolean).length
  if (modes === 0) return { error: 'нужен режим: запрос текстом, --query, --build, --stats, --maintenance или --accept' }
  if (modes > 1) return { error: 'укажите один режим: запрос, --build, --stats, --maintenance или --accept' }
  if (opts.query === '') return { error: 'пустой запрос' }
  return opts
}

function usage() {
  return [
    'использование: node scripts/memory.mjs [опции] ["вопрос" | --query "вопрос" | --build | --stats | --maintenance | --accept]',
    '  --json        JSON: {outcome, query, snapshot, fragments[]}',
    '  --limit N     сколько фрагментов (по умолчанию 5)',
    '  --no-build    не обновлять индекс перед поиском',
    '  --root DIR    корень репозитория (для проверки на копии)',
    '  --index FILE  файл индекса (по умолчанию <root>/.cache/memory/memory.sqlite)',
    '  --recall FILE выжимка истории (по умолчанию .cache/recall/corpus.tsv)',
  ].join('\n')
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.error) {
    console.error(opts.error)
    return 2
  }
  if (opts.help) {
    console.log(usage())
    return 0
  }
  const common = { root: opts.root, indexPath: opts.indexPath, recallPath: opts.recallPath }
  if (opts.build) {
    const stats = build({ ...common, force: opts.force })
    if (opts.json) console.log(JSON.stringify(stats, null, 2))
    else console.log(`индекс: ${stats.index}\nфайлов ${stats.files}, обновлено ${stats.indexed}, без изменений ${stats.skipped}, удалено ${stats.removed}, фрагментов ${stats.totalChunks}, recall ${stats.recall?.chunks ?? 0}${stats.recall?.skipped ? ' (без изменений)' : ''}\nразмер ${(stats.sizeBytes / 1024).toFixed(0)} КБ, ${stats.ms} мс`)
    return 0
  }
  if (opts.maintenance) {
    const res = maintenance(common)
    if (opts.json) console.log(JSON.stringify(res, null, 2))
    else console.log(`обслуживание: integrity ${res.integrity}, optimize ${res.optimized ? 'да' : 'нет'}, vacuum ${res.vacuumed ? 'да' : 'нет'}, ${res.sizeBytes} байт, ${res.ms} мс`)
    return res.ok ? 0 : 1
  }
  if (opts.stats) {
    const stats = build({ ...common })
    console.log(`индекс: ${stats.index}\nфайлов ${stats.files}, фрагментов ${stats.totalChunks}, recall строк ${stats.recall?.chunks ?? 0}, размер ${(stats.sizeBytes / 1024).toFixed(0)} КБ\nобновлено ${stats.indexed}, без изменений ${stats.skipped}, ${stats.ms} мс`)
    return 0
  }
  if (opts.accept) {
    const res = acceptance(common)
    for (const r of res.rows) console.log(`${r.hit ? '✓' : '✗'} ${r.q}\n    ожидался ${r.expected}; топ-3: ${r.top.join(', ') || '—'}`)
    console.log(`попаданий в топ-3: ${res.hits}/${res.total} (порог 6/8) — ${res.ok ? 'ок' : 'не набрано'}`)
    return res.ok ? 0 : 1
  }
  const result = search({ ...common, query: opts.query, limit: opts.limit, autoBuild: !opts.noBuild })
  if (opts.json) console.log(JSON.stringify(result, null, 2))
  else console.log(formatHuman(result))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main()
  } catch (error) {
    console.error(`ошибка: ${error.message}`)
    process.exitCode = 1
  }
}
