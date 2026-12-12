#!/usr/bin/env node
/**
 * @file scripts/memory-search.mjs
 * @role Поиск «где мы это решали» по смыслу: индекс фрагментов `docs/` и карточек
 *       `docs/sessions/` через серверный Ollama (bge-m3), запрос — косинусная
 *       близость, ответ — топ-5 фрагментов с путями и строками. Модель не
 *       вызывается: это поиск, а не генерация.
 * @exports main, parseArgs, collectFiles, docProfile, embedTexts, buildIndex,
 *          searchIndex, cosine, topK, encodeVector, decodeVector, saveIndex,
 *          loadIndex, estimateTokens, QUESTIONS, bench
 *
 * Зачем: новая сессия начинается с «прочитай AGENTS и docs» — это 3,8 МБ, около
 * 1,5 млн токенов и минуты. Карта знаний (docs/knowledge-map.md) отвечает на
 * «где у нас про X» по словарю; этот индекс отвечает на «где мы это обсуждали»
 * по смыслу. Индекс — выжимка, а не замена первоисточника: спорное решение
 * всё равно открывается целиком.
 *
 * Ollama: серверный `bge-m3` (1024 измерения), адрес — OLLAMA_URL или
 * http://172.20.0.1:11434. Индекс — `.cache/memory-index.json` (в git не идёт).
 * Без Ollama скрипт честно падает с кодом 2, а не выдумывает ответ.
 *
 * Использование:
 *   node scripts/memory-search.mjs --build            # собрать/дополнить индекс
 *   node scripts/memory-search.mjs --build --force    # пересобрать с нуля
 *   node scripts/memory-search.mjs --query "вопрос"   # топ-5 с путями
 *   node scripts/memory-search.mjs --query "..." --json
 *   node scripts/memory-search.mjs --stats            # что в индексе
 *   node scripts/memory-search.mjs --check            # индекс разошёлся с docs/?
 *   node scripts/memory-search.mjs --bench            # 5 вопросов: попадания и токены
 *
 * Код возврата: 0 — ок, 1 — расхождение или провал приёмки, 2 — аргументы/Ollama.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0) })

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
const INDEX_PATH = '.cache/memory-index.json'
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://172.20.0.1:11434'
const MODEL = process.env.MEMORY_SEARCH_MODEL || 'bge-m3'
const INDEX_VERSION = 2
const PROFILE_CHARS = 1200
const EMBED_BATCH = 8
// Русский markdown: примерно 2,5 символа на токен (docs/decisions/0020: 3 МБ ≈ 1,2–1,5 млн).
const CHARS_PER_TOKEN = 2.5

/** Сколько это примерно токенов — по той же оценке, что в 0020. */
function estimateTokens(chars) {
  return Math.round(chars / CHARS_PER_TOKEN)
}

function sha1(text) {
  return createHash('sha1').update(text).digest('hex')
}

/** Все markdown-файлы `docs/` (включая карточки `docs/sessions/`). */
function collectFiles(repo = DEFAULT_REPO) {
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(relative(repo, full))
    }
  }
  walk(join(repo, 'docs'))
  // Карточки сессий — первыми: «где мы это обсуждали» спрашивают чаще, а индекс
  // на CPU собирается долго; если прогон прервётся, ценное уже внутри.
  return out.sort((a, b) => {
    const wa = a.startsWith("docs/sessions/") ? 0 : 1
    const wb = b.startsWith("docs/sessions/") ? 0 : 1
    return wa - wb || a.localeCompare(b)
  })
}

/**
 * «Голова документа»: заголовок, начало и список разделов — один вектор на файл.
 *
 * Почему не режем на фрагменты по 3000 символов: корпус — 3,8 МБ, а bge-m3 на
 * 6 vCore даёт ~450 символов в секунду, то есть фрагментный индекс — часы.
 * Голова даёт полное покрытие за минуты и отвечает на вопрос «где это», а не
 * «в какой строке»; строка в ответе — 1, точное место человек открывает сам.
 * Фрагментный режим — отдельный долг в docs/backlog.md.
 *
 * Возвращает [{ line, text }] — тот же контракт, что был у chunkText.
 */
function docProfile(text, { maxChars = PROFILE_CHARS } = {}) {
  let clean = String(text).replace(/\r\n/g, '\n').trim()
  if (!clean) return []
  // Шапка карточек (--- key: value ---) — служебная: в текст профиля не идёт.
  const front = /^---\n[\s\S]*?\n---\n/.exec(clean)
  if (front) clean = clean.slice(front[0].length).trim()
  const lines = clean.split('\n')
  const titleLine = lines.find((line) => /^#\s+\S/.test(line)) || ''
  const title = (titleLine || lines[0] || '').replace(/^#\s+/, '').trim()

  const intro = []
  for (const line of lines) {
    if (line === titleLine) continue
    if (/^#{1,4}\s/.test(line)) break
    if (line.trim()) intro.push(line.trim())
    if (intro.join(' ').length >= 320) break
  }

  // Разделы важнее «ещё немного вступления»: на вопрос «как проверяют карточку»
  // отвечает заголовок раздела и его первая строка, а не первый абзац документа.
  const sections = []
  let current = null
  for (const line of lines) {
    const head = /^#{2,4}\s+(\S.*)$/.exec(line)
    if (head) {
      current = { title: head[1].trim(), text: '' }
      sections.push(current)
      continue
    }
    if (current && !current.text && line.trim() && !line.startsWith('|')) current.text = line.trim()
  }

  const parts = [title, intro.join(' ').slice(0, 320)]
  for (const section of sections.slice(0, 14)) {
    parts.push(section.text ? `• ${section.title}: ${section.text}` : `• ${section.title}`)
  }
  const out = parts.filter(Boolean).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return [{ line: 1, text: out.slice(0, maxChars + 500) }]
}/** Вектор в base64 float32: 1024 числа — 5,5 КБ строки вместо 20 КБ JSON-массива. */
function encodeVector(values) {
  const vec = Float32Array.from(values)
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString('base64')
}

function decodeVector(b64) {
  const buf = Buffer.from(b64, 'base64')
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
}

/** Нормализуем: косинус тогда считается просто скалярным произведением. */
function normalizeVector(values) {
  let sum = 0
  for (const v of values) sum += v * v
  const len = Math.sqrt(sum) || 1
  return Array.from(values, (v) => v / len)
}

function cosine(a, b) {
  let dot = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) dot += a[i] * b[i]
  return dot
}

/** Топ-k по убыванию близости; ties сохраняют порядок документов. */
function topK(scored, k) {
  return [...scored].sort((a, b) => b.score - a.score).slice(0, k)
}

/** Ollama /api/embed: одна или несколько строк за раз. */
async function embedTexts(texts, { url = OLLAMA_URL, model = MODEL, fetchImpl = fetch } = {}) {
  const out = []
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH)
    let response
    try {
      response = await fetchImpl(`${url}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: batch }),
        signal: AbortSignal.timeout(180000),
      })
    } catch (err) {
      throw new Error(`Ollama недоступна по ${url} (${err.message}) — индекс не строится`)
    }
    if (!response.ok) {
      throw new Error(`Ollama ${url}: HTTP ${response.status} на /api/embed (модель ${model})`)
    }
    const body = await response.json()
    if (!Array.isArray(body.embeddings) || body.embeddings.length !== batch.length) {
      throw new Error('Ollama вернула не то число векторов — проверьте модель bge-m3')
    }
    out.push(...body.embeddings.map(normalizeVector))
  }
  return out
}

function emptyIndex() {
  return { version: INDEX_VERSION, model: MODEL, profileChars: PROFILE_CHARS, builtAt: null, files: {} }
}

function loadIndex(repo = DEFAULT_REPO, indexPath = INDEX_PATH) {
  const file = resolve(repo, indexPath)
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (data.version !== INDEX_VERSION || data.model !== MODEL) return null
    return data
  } catch {
    return null
  }
}

function saveIndex(index, repo = DEFAULT_REPO, indexPath = INDEX_PATH) {
  const file = resolve(repo, indexPath)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  index.builtAt = new Date().toISOString()
  writeFileSync(file, JSON.stringify(index), { mode: 0o600 })
  return file
}

/**
 * Сборка индекса. `embed` можно подменить в тестах; по умолчанию — Ollama.
 * Файл без изменений (тот же sha1) не пересчитывается: индекс собирается
 * инкрементально, поэтому ежедневный прогон стоит секунды, а не минуты.
 */
async function buildIndex({
  repo = DEFAULT_REPO,
  indexPath = INDEX_PATH,
  force = false,
  embed = (texts) => embedTexts(texts),
  log = () => {},
} = {}) {
  const previous = force ? null : loadIndex(repo, indexPath)
  const index = emptyIndex()
  const files = collectFiles(repo)
  let reused = 0
  let embedded = 0
  let done = 0
  // Чекпоинт: первый прогон по 368 документам идёт часами, и терять его
  // из-за обрыва нельзя — сохраняем каждые 20 файлов; продолжение допишет остальное.
  const checkpoint = (forceSave = false) => {
    if (forceSave || done % 20 === 0) saveIndex(index, repo, indexPath)
  }

  for (const rel of files) {
    const text = readFileSync(resolve(repo, rel), 'utf8')
    const digest = sha1(text)
    const old = previous && previous.files[rel]
    if (old && old.sha === digest) {
      index.files[rel] = old
      reused += 1
      done += 1
      checkpoint()
      continue
    }
    const chunks = docProfile(text)
    const vectors = await embed(chunks.map((c) => c.text))
    index.files[rel] = {
      sha: digest,
      chunks: chunks.map((chunk, i) => ({ line: chunk.line, text: chunk.text, vec: encodeVector(vectors[i]) })),
    }
    embedded += chunks.length
    done += 1
    checkpoint()
    log(`  ${rel}: ${chunks.length} фрагментов`)
  }
  checkpoint(true)
  index.builtAt = new Date().toISOString()
  return { index, files: files.length, reused, embedded }
}

/** Поиск по готовому индексу; embed — тот же контракт, что у сборки. */
async function searchIndex(query, {
  index,
  top = 5,
  embed = (texts) => embedTexts(texts),
} = {}) {
  if (!index) throw new Error('индекса нет — сначала --build')
  const [vector] = await embed([query])
  const scored = []
  for (const [path, file] of Object.entries(index.files)) {
    for (const chunk of file.chunks) {
      scored.push({ path, line: chunk.line, text: chunk.text, score: cosine(vector, decodeVector(chunk.vec)) })
    }
  }
  return topK(scored, top)
}

function snippet(text, width = 110) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > width ? `${flat.slice(0, width - 1)}…` : flat
}

/** Пять контрольных вопросов приёмки: ожидаемый документ должен быть в топ-5. */
const QUESTIONS = [
  {
    q: 'куда уходят внешние копии бэкапа и сколько архивов хранится',
    expect: 'docs/offsite-backup.md',
  },
  {
    q: 'почему для задач выбрали Plane, а не Битрикс24',
    expect: 'docs/opensource-task-system.md',
  },
  {
    q: 'почему не завели базу и вектора для памяти проекта',
    expect: 'docs/decisions/0020-project-memory.md',
  },
  {
    q: 'что писать в карточке сессии и как её проверяют',
    expect: 'docs/spiral/protocol.md',
  },
  {
    q: 'как включён двухфакторный вход для Portainer через Authelia',
    expect: 'docs/authelia.md',
  },
]

/** Замер «до/после» по тем же пяти вопросам: корпус против топ-5 фрагментов. */
async function bench({ repo = DEFAULT_REPO, indexPath = INDEX_PATH, log = () => {} } = {}) {
  const index = loadIndex(repo, indexPath)
  if (!index) throw new Error('индекса нет — сначала --build')
  const files = collectFiles(repo)
  const corpusChars = files.reduce((sum, rel) => sum + statSync(resolve(repo, rel)).size, 0)
  const rows = []
  for (const item of QUESTIONS) {
    const started = Date.now()
    const results = await searchIndex(item.q, { index, top: 5 })
    const rank = results.findIndex((r) => r.path === item.expect)
    const chars = results.reduce((sum, r) => sum + r.text.length, 0)
    rows.push({
      question: item.q,
      expect: item.expect,
      rank: rank + 1,
      hit: rank >= 0,
      chars,
      ms: Date.now() - started,
      top: results.map((r) => ({ path: r.path, line: r.line, score: Number(r.score.toFixed(3)) })),
    })
    log(`  ${rank >= 0 ? `ok (место ${rank + 1})` : 'мимо'} · ${chars} симв. · ${item.q}`)
  }
  return {
    corpusChars,
    corpusTokens: estimateTokens(corpusChars),
    rows,
    hits: rows.filter((r) => r.hit).length,
    avgChars: Math.round(rows.reduce((s, r) => s + r.chars, 0) / rows.length),
  }
}

function parseArgs(argv) {
  const out = { query: '', top: 5, json: false, build: false, force: false, stats: false, check: false, bench: false, quiet: false, repo: '', index: '' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--build') out.build = true
    else if (arg === '--force') out.force = true
    else if (arg === '--stats') out.stats = true
    else if (arg === '--check') out.check = true
    else if (arg === '--bench') out.bench = true
    else if (arg === '--json') out.json = true
    else if (arg === '--quiet') out.quiet = true
    else if (arg === '--repo') out.repo = argv[++i] ?? ''
    else if (arg === '--index') out.index = argv[++i] ?? ''
    else if (arg === '--query') out.query = argv[++i] ?? ''
    else if (arg === '--top') out.top = Number(argv[++i] ?? 5)
    else if (!arg.startsWith('-') && !out.query) out.query = arg
  }
  return out
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const repo = args.repo ? resolve(args.repo) : DEFAULT_REPO
  const indexPath = args.index || INDEX_PATH
  const log = args.quiet ? () => {} : (line) => console.error(line)

  if (!args.build && !args.query && !args.stats && !args.check && !args.bench) {
    console.error('usage: memory-search --build | --query "…" | --stats | --check | --bench')
    return 2
  }

  if (args.build) {
    const { index, files, reused, embedded } = await buildIndex({ repo, indexPath, force: args.force, log })
    const file = saveIndex(index, repo, indexPath)
    const chunks = Object.values(index.files).reduce((s, f) => s + f.chunks.length, 0)
    console.log(`индекс: ${files} файлов, ${chunks} фрагментов (новых ${embedded}, переиспользовано ${reused} файлов)`)
    console.log(`файл: ${file}`)
    return 0
  }

  if (args.check) {
    const index = loadIndex(repo, indexPath)
    if (!index) {
      console.log('индекса нет — нужен --build')
      return 1
    }
    const files = collectFiles(repo)
    const missing = files.filter((rel) => !index.files[rel])
    const stale = files.filter((rel) => index.files[rel] && index.files[rel].sha !== sha1(readFileSync(resolve(repo, rel), 'utf8')))
    const extra = Object.keys(index.files).filter((rel) => !files.includes(rel))
    for (const rel of missing) console.log(`нет: ${rel}`)
    for (const rel of stale) console.log(`устарел: ${rel}`)
    for (const rel of extra) console.log(`лишний: ${rel}`)
    const bad = missing.length + stale.length + extra.length
    console.log(`индекс: ${files.length} документов, расхождений ${bad}`)
    return bad ? 1 : 0
  }

  if (args.stats) {
    const index = loadIndex(repo, indexPath)
    if (!index) {
      console.log('индекса нет — нужен --build')
      return 1
    }
    const chunks = Object.values(index.files).reduce((s, f) => s + f.chunks.length, 0)
    const chars = Object.values(index.files).reduce((s, f) => s + f.chunks.reduce((c, ch) => c + ch.text.length, 0), 0)
    console.log(`модель: ${index.model} · файлов: ${Object.keys(index.files).length} · фрагментов: ${chunks}`)
    console.log(`объём фрагментов: ${(chars / 1e6).toFixed(2)} МБ ≈ ${estimateTokens(chars)} токенов`)
    console.log(`собран: ${index.builtAt} · файл: ${resolve(repo, indexPath)}`)
    return 0
  }

  if (args.bench) {
    const report = await bench({ repo, indexPath, log })
    if (args.json) {
      console.log(JSON.stringify(report, null, 2))
      return report.hits >= 4 ? 0 : 1
    }
    console.log(`корпус: ${(report.corpusChars / 1e6).toFixed(2)} МБ ≈ ${report.corpusTokens} токенов`)
    console.log(`доля попаданий: ${report.hits}/${report.rows.length} · топ-5: в среднем ${report.avgChars} симв. ≈ ${estimateTokens(report.avgChars)} токенов`)
    for (const row of report.rows) {
      console.log(`${row.hit ? 'ok  ' : 'МИМО'} место ${row.rank || '-'}: ${row.expect} · ${row.chars} симв. ≈ ${estimateTokens(row.chars)} ток. · ${row.question}`)
    }
    return report.hits >= 4 ? 0 : 1
  }

  const index = loadIndex(repo, indexPath)
  if (!index) {
    console.error('индекса нет — сначала node scripts/memory-search.mjs --build')
    return 2
  }
  const results = await searchIndex(args.query, { index, top: args.top })
  if (args.json) {
    console.log(JSON.stringify({ query: args.query, results }, null, 2))
    return 0
  }
  results.forEach((r, i) => {
    console.log(`${i + 1}. ${r.path}:${r.line}  (${r.score.toFixed(3)})`)
    console.log(`   ${snippet(r.text)}`)
  })
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error('memory-search:', err.message)
    process.exit(2)
  })
}

export {
  main,
  parseArgs,
  collectFiles,
  docProfile,
  embedTexts,
  buildIndex,
  searchIndex,
  cosine,
  topK,
  encodeVector,
  decodeVector,
  saveIndex,
  loadIndex,
  estimateTokens,
  QUESTIONS,
  bench,
  INDEX_PATH,
  MODEL,
  PROFILE_CHARS,
}
