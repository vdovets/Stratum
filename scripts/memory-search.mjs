#!/usr/bin/env node
/**
 * @file scripts/memory-search.mjs
 * @role Поиск «где мы это решали» по смыслу: индекс фрагментов `docs/` и карточек
 *       `docs/sessions/`, `AGENTS.md`, `infra` (md) и `projects/<проект>/docs` через
 *       серверный Ollama (bge-m3), запрос — косинусная
 *       близость, ответ — топ-5 фрагментов с путями и строками. Модель не
 *       вызывается: это поиск, а не генерация.
 * @exports main, parseArgs, collectFiles, chunkText, embedTexts, buildIndex,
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
 *   node scripts/memory-search.mjs --query "вопрос"   # топ-5 с путями (предупредит, если индекс отстал)
 *   node scripts/memory-search.mjs --query "..." --json
 *   node scripts/memory-search.mjs --query "..." --allow-stale  # без кода 4 при отставании
 *   node scripts/memory-search.mjs --query "..." --lang ru     # фильтр по языку контента (ru/en/zh/mixed/und)
 *   node scripts/memory-search.mjs --stats            # что в индексе
 *   node scripts/memory-search.mjs --check            # индекс разошёлся с docs/?
 *   node scripts/memory-search.mjs --bench            # 5 вопросов: попадания и токены
 *
 * Код возврата: 0 — ок, 1 — расхождение или провал приёмки, 2 — аргументы/Ollama,
 * 3 — уже идёт сборка, 4 — индекс отстал от docs/ (--query; --allow-stale снимает).
 */
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { detectLanguage, isSupportedLanguage } from './lib/content-lang.mjs'

process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0) })

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
const INDEX_PATH = '.cache/memory-index.json'
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://172.20.0.1:11434'
const MODEL = process.env.MEMORY_SEARCH_MODEL || 'bge-m3'
const INDEX_VERSION = 3
const CHUNK_CHARS = 1500
const EMBED_BATCH = 8
const HISTORY_WEIGHT = 0.95
const EXIT_STALE = 4
// Русский markdown: примерно 2,5 символа на токен (docs/decisions/0020: 3 МБ ≈ 1,2–1,5 млн).
const CHARS_PER_TOKEN = 2.5

/** Сколько это примерно токенов — по той же оценке, что в 0020. */
function estimateTokens(chars) {
  return Math.round(chars / CHARS_PER_TOKEN)
}

function sha1(text) {
  return createHash('sha1').update(text).digest('hex')
}

/**
 * Markdown-файлы для индекса: `docs` целиком, `AGENTS.md`, `infra` (md) и
 * `projects/<проект>/docs`. Скрытые каталоги и не-docs файлы проектов не входят.
 */
function collectFiles(repo = DEFAULT_REPO) {
  const out = []
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(relative(repo, full))
    }
  }
  walk(join(repo, 'docs'))
  walk(join(repo, 'infra'))
  const projects = join(repo, 'projects')
  if (existsSync(projects)) {
    for (const entry of readdirSync(projects, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) walk(join(projects, entry.name, 'docs'))
    }
  }
  if (existsSync(join(repo, 'AGENTS.md'))) out.push('AGENTS.md')
  // Карточки сессий — первыми: «где мы это обсуждали» спрашивают чаще, а индекс
  // на CPU собирается долго; если прогон прервётся, ценное уже внутри.
  return [...new Set(out)].sort((a, b) => {
    const wa = a.startsWith("docs/sessions/") ? 0 : 1
    const wb = b.startsWith("docs/sessions/") ? 0 : 1
    return wa - wb || a.localeCompare(b)
  })
}

/**
 * Фрагменты документа: абзацами, до CHUNK_CHARS символов, со строкой начала.
 *
 * Почему так, а не «голова документа»: голова отвечает «где», но не «в какой
 * строке». Полный фрагментный индекс дороже (корпус 3,8 МБ против ~0,45 МБ
 * голов), но точнее; 13.12 решено строить его, а голову оставить в истории.
 * Шапка карточек (`--- … ---`) в фрагменты не идёт: это служебные поля.
 */
function chunkText(text, { maxChars = CHUNK_CHARS, minChars = 120 } = {}) {
  let clean = String(text).replace(/\r\n/g, '\n').trim()
  if (!clean) return []
  const front = /^---\n[\s\S]*?\n---\n/.exec(clean)
  let offset = 0
  if (front) { offset = front[0].split('\n').length - 1; clean = clean.slice(front[0].length).trim() }
  const lines = clean.split('\n')
  const chunks = []
  let buf = []
  let chars = 0
  let start = 0
  const flush = () => {
    const body = buf.join('\n').trim()
    if (body.length >= minChars) chunks.push({ line: offset + start + 1, text: body })
    buf = []
    chars = 0
  }
  lines.forEach((line, index) => {
    if (!buf.length) start = index
    buf.push(line)
    chars += line.length + 1
    if (chars >= maxChars || (line.trim() === '' && chars >= maxChars * 0.6)) flush()
  })
  flush()
  return chunks
}

/** Вектор в base64 float32: 1024 числа — 5,5 КБ строки вместо 20 КБ JSON-массива. */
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
  return { version: INDEX_VERSION, model: MODEL, chunkChars: CHUNK_CHARS, builtAt: null, files: {} }
}

function indexProblem(data) {
  if (!data || typeof data !== 'object') return 'файл не является JSON-объектом'
  if (data.version !== INDEX_VERSION) return `версия ${data.version ?? '?'} ≠ ${INDEX_VERSION}`
  if (data.model !== MODEL) return `модель ${data.model ?? '?'} ≠ ${MODEL}`
  if (data.chunkChars !== CHUNK_CHARS) return `chunkChars ${data.chunkChars ?? '?'} ≠ ${CHUNK_CHARS}`
  if (data.files && typeof data.files === 'object') {
    for (const [rel, file] of Object.entries(data.files)) {
      if (file?.model && file.model !== MODEL) return `${rel}: модель ${file.model} ≠ ${MODEL}`
      if (file?.chunkChars && file.chunkChars !== CHUNK_CHARS) return `${rel}: chunkChars ${file.chunkChars} ≠ ${CHUNK_CHARS}`
    }
  }
  return null
}

/** Индекс и причина, почему он не подходит: missing, parse, incompatible. */
function readIndex(repo = DEFAULT_REPO, indexPath = INDEX_PATH) {
  const file = resolve(repo, indexPath)
  if (!existsSync(file)) return { index: null, reason: 'missing' }
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    const problem = indexProblem(data)
    if (problem) return { index: null, reason: `incompatible: ${problem}` }
    return { index: data, reason: null }
  } catch (err) {
    return { index: null, reason: `parse: ${err.message}` }
  }
}

function loadIndex(repo = DEFAULT_REPO, indexPath = INDEX_PATH) {
  return readIndex(repo, indexPath).index
}

function indexMissingText(reason) {
  if (reason === 'missing') return 'индекса нет — сначала node scripts/memory-search.mjs --build'
  if (String(reason).startsWith('incompatible:')) {
    return `индекс несовместим (${String(reason).slice('incompatible:'.length).trim()}) — пересоберите: node scripts/memory-search.mjs --build`
  }
  return `индекс не читается (${reason}) — пересоберите: node scripts/memory-search.mjs --build`
}

/** Быстрая сверка индекса с файлами на диске по sha1: что отстало. */
function scanFreshness({ repo = DEFAULT_REPO, indexPath = INDEX_PATH, index = null } = {}) {
  const data = index || loadIndex(repo, indexPath)
  if (!data) return null
  const files = collectFiles(repo)
  const missing = []
  const stale = []
  for (const rel of files) {
    const current = data.files[rel]
    if (!current) {
      missing.push(rel)
      continue
    }
    if (current.sha !== sha1(readFileSync(resolve(repo, rel), 'utf8'))) stale.push(rel)
  }
  const present = new Set(files)
  const extra = Object.keys(data.files).filter((rel) => !present.has(rel))
  return { files: files.length, missing, stale, extra, drift: missing.length + stale.length + extra.length }
}

/** Незавершённая сборка живёт отдельно: живой индекс не должен «усыхать» на время прогона. */
function partialPath(indexPath = INDEX_PATH) {
  return `${indexPath}.partial`
}

/**
 * Записать индекс. `atomic` — через временный файл и rename: читатель видит либо
 * старую версию целиком, либо новую, но не полуфайл.
 */
function saveIndex(index, repo = DEFAULT_REPO, indexPath = INDEX_PATH, { atomic = false } = {}) {
  const file = resolve(repo, indexPath)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  index.builtAt = new Date().toISOString()
  const body = JSON.stringify(index)
  if (atomic) {
    const tmp = `${file}.tmp-${process.pid}`
    writeFileSync(tmp, body, { mode: 0o600 })
    renameSync(tmp, file)
  } else {
    writeFileSync(file, body, { mode: 0o600 })
  }
  return file
}

/**
 * Сборка индекса. `embed` можно подменить в тестах; по умолчанию — Ollama.
 * Файл без изменений (тот же sha1) не пересчитывается: индекс собирается
 * инкрементально, поэтому ежедневный прогон стоит секунды, а не минуты.
 */
/** Замок сборки: один писатель индекса — один lock-файл рядом с индексом. */
function lockPath(indexPath = INDEX_PATH) {
  return `${indexPath}.lock`
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    // EPERM — процесс жив, просто чужой.
    return err && err.code === 'EPERM'
  }
}

/** Сколько живёт замок без обновления: дольше любой сборки (TimeoutStartSec=6h). */
const LOCK_TTL_MS = Number(process.env.MEMORY_LOCK_TTL_MS || 8 * 60 * 60 * 1000)
/** Пауза, чтобы создатель успел записать pid в только что созданный файл. */
const LOCK_GRACE_MS = 200

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function readLock(file) {
  try {
    const holder = JSON.parse(readFileSync(file, 'utf8'))
    return holder && typeof holder === 'object' ? holder : null
  } catch {
    return null
  }
}

function writeLock(file) {
  const fd = openSync(file, 'wx', 0o600)
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  } finally {
    // fd не должен жить всю сборку.
    closeSync(fd)
  }
}

/** Снять замок принудительно — только для подтверждённо мёртвого/просроченного. */
function forceRemoveLock(file) {
  try {
    unlinkSync(file)
  } catch {
    // уже снят
  }
}

/** Снять замок, только если он наш: чужой не трогаем. */
function releaseLock(file) {
  const holder = readLock(file)
  if (holder && Number(holder.pid) !== process.pid) return
  try {
    unlinkSync(file)
  } catch {
    // уже снят — не мешает
  }
}

/**
 * Взять замок или отказать. Свой pid и время — в файле, чтобы после kill -9
 * следующий прогон понял, что замок мёртвый, и снял его.
 * Замок старше TTL считается мёртвым даже при живом pid: в контейнере pid
 * переиспользуется после рестарта, и «залипший» замок дал бы зелёный монитор
 * при стареющем индексе.
 */
async function acquireLock(file, log = () => {}) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  try {
    writeLock(file)
    return () => releaseLock(file)
  } catch (err) {
    if (!err || err.code !== 'EEXIST') throw err
  }
  await sleep(LOCK_GRACE_MS)
  let holder = readLock(file)
  if (!holder) {
    holder = readLock(file)
  }
  const alive = holder ? pidAlive(Number(holder.pid)) : false
  const born = holder && holder.at ? Date.parse(holder.at) : 0
  const expired = !alive || !born || Date.now() - born > LOCK_TTL_MS
  if (!expired) {
    throw new Error(`уже идёт сборка индекса (pid ${holder.pid}, с ${holder.at || '?'}) — дождитесь её или снимите ${file}, если процесс точно убит`)
  }
  log(`замок ${file} был мёртв (pid ${holder ? holder.pid : '?'}) — снимаем и продолжаем`)
  forceRemoveLock(file)
  writeLock(file)
  return () => releaseLock(file)
}

/** Одна строка о замке для `--check` и `--stats`. */
function lockNotice(repo, indexPath) {
  const lockFile = resolve(repo, lockPath(indexPath))
  if (!existsSync(lockFile)) return null
  const holder = readLock(lockFile)
  if (holder && pidAlive(Number(holder.pid))) {
    return `сейчас идёт сборка: ${lockPath(indexPath)} (pid ${holder.pid}) — числа ниже по прошлому индексу`
  }
  return `в замке нет живого писателя: ${lockPath(indexPath)} — снимет --build`
}

async function buildIndex({
  repo = DEFAULT_REPO,
  indexPath = INDEX_PATH,
  force = false,
  embed = (texts) => embedTexts(texts),
  log = () => {},
} = {}) {
  // Замок внутри скрипта: таймер, ручной запуск и будущие обёртки идут через один
  // вход. Внешний flock в refresh.sh остаётся, но он не защищает ручной `--build`.
  const lockFile = resolve(repo, lockPath(indexPath))
  const release = await acquireLock(lockFile, log)
  try {
    return await buildIndexLocked({ repo, indexPath, force, embed, log })
  } finally {
    release()
  }
}

async function buildIndexLocked({
  repo = DEFAULT_REPO,
  indexPath = INDEX_PATH,
  force = false,
  embed = (texts) => embedTexts(texts),
  log = () => {},
} = {}) {
  // Продолжение — из partial, если есть: оборванная сборка не начинается заново.
  const partialIndexPath = partialPath(indexPath)
  if (force) rmSync(resolve(repo, partialIndexPath), { force: true })
  // База — живой индекс, поверх него partial: иначе продолжение теряет
  // переиспользование файлов, которые в partial ещё не попали.
  const live = force ? null : loadIndex(repo, indexPath)
  const part = force ? null : loadIndex(repo, partialIndexPath)
  const previous = live || part
    ? { ...(live || emptyIndex()), files: { ...((live && live.files) || {}), ...((part && part.files) || {}) } }
    : null
  const index = emptyIndex()
  const files = collectFiles(repo)
  let reused = 0
  let embedded = 0
  let reusedChunks = 0
  let done = 0
  // Чекпоинт: первый прогон по 368 документам идёт часами, и терять его
  // из-за обрыва нельзя — сохраняем каждые 20 файлов; продолжение допишет остальное.
  // Чекпоинт пишется в *.partial, а не в живой индекс: иначе на время пересборки
  // покрытие падает (13.12 видели 140 файлов из 420) и поиск отвечает по обрезку.
  const checkpoint = () => {
    if (done % 20 === 0) saveIndex(index, repo, partialIndexPath)
  }

  for (const rel of files) {
    const text = readFileSync(resolve(repo, rel), 'utf8')
    const digest = sha1(text)
    const old = previous && previous.files[rel]
    const sameChunking = old && (!old.model || old.model === MODEL) && (!old.chunkChars || old.chunkChars === CHUNK_CHARS)
    if (old && old.sha === digest && sameChunking) {
      index.files[rel] = { ...old, model: MODEL, chunkChars: CHUNK_CHARS }
      reused += 1
      done += 1
      checkpoint()
      continue
    }
    const chunks = chunkText(text)
    // Кэш на уровне чанка: при правке абзаца неизменённые фрагменты сохраняют
    // свой вектор, в Ollama уходят только новые. Старый индекс без `h` тоже
    // годится — хэш считается по тексту фрагмента.
    const cached = new Map()
    if (old && sameChunking && Array.isArray(old.chunks)) {
      for (const chunk of old.chunks) cached.set(chunk.h || sha1(chunk.text), chunk)
    }
    const built = chunks.map((chunk) => {
      const h = sha1(chunk.text)
      const oldChunk = cached.get(h)
      return { line: chunk.line, text: chunk.text, h, vec: oldChunk ? oldChunk.vec : null }
    })
    const missing = built.filter((chunk) => !chunk.vec)
    if (missing.length) {
      const vectors = await embed(missing.map((chunk) => chunk.text))
      let i = 0
      for (const chunk of built) if (!chunk.vec) chunk.vec = encodeVector(vectors[i++])
    }
    reusedChunks += built.length - missing.length
    index.files[rel] = {
      sha: digest,
      model: MODEL,
      chunkChars: CHUNK_CHARS,
      chunks: built,
    }
    embedded += missing.length
    done += 1
    checkpoint()
    log(`  ${rel}: ${built.length} фрагментов (новых ${missing.length})`)
  }
  // Готовый индекс подменяет живой одним rename, затем partial убирается.
  saveIndex(index, repo, indexPath, { atomic: true })
  rmSync(resolve(repo, partialIndexPath), { force: true })
  index.builtAt = new Date().toISOString()
  return { index, files: files.length, reused, embedded, reusedChunks }
}

/** docs/history/ и docs/archive/ не выигрывают у канонических docs/ при близких оценках. */
function pathWeight(path) {
  return /^docs\/(?:history|archive)\//.test(String(path)) ? HISTORY_WEIGHT : 1
}

/** Итоговый вес источника: history/archive ×0.95, вторичные подборки ×0.7. */
function sourceWeight(path) {
  let w = pathWeight(path)
  if (/^docs\/(?:history|archive)\//.test(path)) w *= HISTORICAL_WEIGHT
  if (/^docs\/(?:sessions|prompts|reports|portal)\//.test(path)) w *= DERIVATIVE_WEIGHT
  if (/^docs\/spiral\/checks-/.test(path)) w *= CHECKS_WEIGHT
  return w
}

/** Поиск по готовому индексу; embed — тот же контракт, что у сборки. */
/**
 * Лексический слой памяти (P3): BM25 по словам с лёгким русским стеммером,
 * заголовкам и пути. Он ловит точные термины там, где косинус промахивается
 * («параллельные сессии», «целостность», «кросс-тесты»), и не требует
 * пересборки эмбеддингов: токены считаются по уже лежащим в индексе фрагментам.
 */
const BM25_K1 = 1.2
const BM25_B = 0.75
const TITLE_WEIGHT = 4
// Вес лексики относительно косинуса: после роста корпуса (724 файла) 0.15
// даёт лучший баланс smoke-набора, чем RRF по рангам фрагментов.
const PATH_LEXICAL_WEIGHT = 0.15
// Вторичные источники (сессии, промпты, отчёты, портал) и разовые check-отчёты
// не должны выигрывать у канонических документов при близких оценках.
const DERIVATIVE_WEIGHT = 0.7
const CHECKS_WEIGHT = 0.7
// history/archive уже имеют 0.95 в pathWeight; в гибриде ещё мягче, чтобы
// дубли истории не вытесняли канонический документ (Q2: parallel-sessions в топ-3).
const HISTORICAL_WEIGHT = 0.9
const STOPWORDS = new Set([
  'и', 'в', 'во', 'на', 'по', 'с', 'со', 'из', 'к', 'ко', 'о', 'об', 'обо', 'от', 'до',
  'за', 'под', 'над', 'при', 'для', 'без', 'через', 'что', 'как', 'где', 'когда',
  'почему', 'зачем', 'куда', 'кто', 'это', 'этот', 'эта', 'эти', 'то', 'тот', 'та', 'те',
  'а', 'но', 'не', 'ни', 'или', 'либо', 'же', 'ли', 'бы', 'мы', 'вы', 'они', 'он', 'она',
  'оно', 'их', 'его', 'её', 'ее', 'у', 'сколько', 'какой', 'какая', 'какие', 'чем', 'чего',
  'кому', 'кого', 'так', 'там', 'тут', 'уже', 'еще', 'ещё', 'только', 'можно', 'нужно', 'надо',
])
const RU_ENDINGS = [
  'иями', 'ями', 'ами', 'ией', 'ого', 'ему', 'ому', 'его', 'ыми', 'ими', 'уются', 'аются',
  'ится', 'атся', 'ться', 'тся', 'ать', 'ять', 'ить', 'еть', 'уть', 'ишь', 'ышь', 'ете',
  'ите', 'ют', 'ут', 'ат', 'ят', 'ет', 'ит', 'ешь', 'ует', 'уют', 'ая', 'яя', 'ое', 'ее',
  'ые', 'ие', 'ую', 'юю', 'ой', 'ей', 'ом', 'ем', 'ах', 'ях', 'ов', 'ев', 'ий', 'ый',
  'ия', 'ья', 'ию', 'ью', 'ье', 'ии', 'ьи', 'ам', 'ям', 'ых', 'их', 'а', 'я', 'о', 'е',
  'у', 'ю', 'ы', 'и', 'ь', 'й',
]

/** Лёгкий стеммер: снимает самое длинное окончание, оставляя основу ≥ 3 букв. */
export function stemRu(word) {
  const w = String(word).toLowerCase()
  if (w.length < 3) return w
  for (const end of RU_ENDINGS) {
    if (w.length - end.length >= 3 && w.endsWith(end)) return w.slice(0, -end.length)
  }
  return w
}

/** Встроенный словарь доменных CJK-терминов для жадной сегментации (самое длинное совпадение). */
export const CJK_DICTIONARY = [
  '数学', '算法', '数据', '检索', '搜索', '文档', '记忆', '知识', '地图', '会话',
  '计划', '规则', '项目', '系统', '模型', '索引', '翻译', '语言', '内容', '任务',
  '插件', '测试', '检查', '报告', '时间', '问题', '答案', '网站', '页面', '用户',
  '权限', '配置', '状态', '历史', '版本', '发布', '更新', '文件', '目录', '路径',
  '命令', '脚本', '接口', '服务', '日志', '错误', '安全', '网络', '端口', '代理',
  '策略', '审批', '批准', '拒绝', '等待', '完成', '失败', '成功', '开始', '结束',
  '本地', '远程', '同步', '备份', '恢复', '删除', '创建', '修改', '读取', '写入',
  '消息', '频道', '主题', '事件', '通知', '邮件', '令牌', '密码', '密钥', '连接',
  '性能', '结果', '过程', '原因', '目标', '步骤', '方法', '例子', '说明', '仓库',
  '代码', '分支', '合并', '评审', '界面', '按钮', '表格', '菜单', '设置',
]
/** Сегментация Han-строки: сначала словарь (жадное длинное совпадение), остаток — биграммы. */
export function segmentHan(text, dictionary = CJK_DICTIONARY) {
  const s = String(text || '')
  const terms = dictionary instanceof Set ? dictionary : new Set(dictionary)
  let maxLen = 0
  for (const term of terms) if (typeof term === 'string' && term.length > maxLen) maxLen = term.length
  const out = []
  let i = 0
  while (i < s.length) {
    let matched = ''
    for (let len = Math.min(maxLen, s.length - i); len >= 2; len -= 1) {
      const candidate = s.slice(i, i + len)
      if (terms.has(candidate)) { matched = candidate; break }
    }
    if (matched) { out.push(matched); i += matched.length; continue }
    if (i + 1 < s.length) { out.push(s.slice(i, i + 2)); i += 1; continue }
    out.push(s[i]); i += 1
  }
  return out
}
/** Токены для BM25: Unicode-слова, без стоп-слов, с основой; латинские -s убираем. */
export function tokenize(text) {
  const raw = String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  const out = []
  for (const word0 of raw) {
    // Китайский/японский Han: словарная сегментация, остаток — биграммы (см. segmentHan).
    if (/^[\p{Script=Han}]+$/u.test(word0)) {
      out.push(...segmentHan(word0))
      continue
    }
    // Латинская диакритика: café == cafe; кириллицу не трогаем (й/ё значимы для стеммера).
    let word = /[\u0400-\u04ff]/.test(word0) ? word0 : word0.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (word.length < 2 || STOPWORDS.has(word)) continue
    let base = stemRu(word)
    if (/^[a-z]+$/.test(base) && base.length > 3 && base.endsWith('s')) base = base.slice(0, -1)
    out.push(base)
  }
  return out
}

/** BM25 по фрагментам: заголовок документа (×4) и путь добавляются как поля. */
function bm25Chunks(query, chunks) {
  const terms = [...new Set(tokenize(query))]
  if (!terms.length) return new Map()
  const docs = []
  const df = new Map()
  let totalLen = 0
  for (const item of chunks) {
    const titleTokens = item.title ? Array.from({ length: TITLE_WEIGHT }, () => tokenize(item.title)).flat() : []
    const pathWords = String(item.path || '').replace(/\.md$/, '').replace(/[\/_.-]+/g, ' ')
    const tokens = tokenize(item.text).concat(titleTokens, tokenize(pathWords))
    const tf = new Map()
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1)
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1)
    docs.push({ key: item.key, tf, len: tokens.length || 1 })
    totalLen += tokens.length
  }
  const n = docs.length || 1
  const avg = totalLen / n || 1
  const scores = new Map()
  for (const d of docs) {
    let score = 0
    for (const term of terms) {
      const f = d.tf.get(term) || 0
      if (!f) continue
      const dfi = df.get(term) || 0
      const idf = Math.log(1 + (n - dfi + 0.5) / (dfi + 0.5))
      score += idf * (f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + BM25_B * (d.len / avg)))
    }
    if (score > 0) scores.set(d.key, score)
  }
  return scores
}

/**
 * Гибридный поиск на уровне документа: max косинуса по фрагментам плюс
 * нормированный BM25 лучших двух фрагментов (min-max по этому запросу),
 * умножить на вес источника; затем выбрать лучший фрагмент файла.
 * `score` в ответе остаётся косинусной близостью (совместимость с bench/тестами),
 * `fused` — итоговая оценка документа, `bm25` — BM25 выбранного фрагмента.
 */
async function searchIndex(query, {
  index,
  top = 5,
  lang = '',
  embed = (texts) => embedTexts(texts),
} = {}) {
  if (lang && !isSupportedLanguage(lang)) throw new Error('неизвестный язык контента: ' + lang)
  if (!index) throw new Error('индекса нет — сначала --build')
  const [vector] = await embed([query])
  const chunks = []
  for (const [path, file] of Object.entries(index.files)) {
    const titleMatch = String(file.chunks[0]?.text || '').match(/^#\s+(.+)$/m)
    const title = titleMatch ? titleMatch[1] : ''
    for (const chunk of file.chunks) {
      const chunkLang = detectLanguage(chunk.text).lang
      if (lang && chunkLang !== lang) continue
      const key = path + '\u0000' + chunk.line
      const raw = cosine(vector, decodeVector(chunk.vec))
      chunks.push({ key, path, line: chunk.line, text: chunk.text, title, lang: chunkLang, score: raw * pathWeight(path), raw })
    }
  }
  const bm25 = bm25Chunks(query, chunks)
  const byPath = new Map()
  let maxBm25 = 0
  for (const chunk of chunks) {
    const lexical = bm25.get(chunk.key) || 0
    if (lexical > maxBm25) maxBm25 = lexical
    let entry = byPath.get(chunk.path)
    if (!entry) {
      entry = { path: chunk.path, weight: sourceWeight(chunk.path), chunks: [], maxCos: -Infinity, lexical: [] }
      byPath.set(chunk.path, entry)
    }
    entry.chunks.push({ ...chunk, lexical })
    if (chunk.raw > entry.maxCos) entry.maxCos = chunk.raw
    if (lexical > 0) entry.lexical.push(lexical)
  }
  let minLex = Infinity
  let maxLex = -Infinity
  for (const entry of byPath.values()) {
    entry.lexical.sort((a, b) => b - a)
    entry.top2 = (entry.lexical[0] || 0) + (entry.lexical[1] || 0)
    if (entry.top2 < minLex) minLex = entry.top2
    if (entry.top2 > maxLex) maxLex = entry.top2
  }
  const span = maxLex - minLex
  const results = []
  for (const entry of byPath.values()) {
    const lexicalNorm = span > 0 ? (entry.top2 - minLex) / span : 0
    const fused = (entry.maxCos + PATH_LEXICAL_WEIGHT * lexicalNorm) * entry.weight
    let hit = entry.chunks[0]
    let hitScore = -Infinity
    for (const chunk of entry.chunks) {
      const value = chunk.raw + PATH_LEXICAL_WEIGHT * (chunk.lexical / (maxBm25 || 1))
      if (value > hitScore || (value === hitScore && chunk.raw > hit.raw)) {
        hit = chunk
        hitScore = value
      }
    }
    results.push({
      path: hit.path,
      line: hit.line,
      text: hit.text,
      score: hit.score,
      lang: hit.lang,
      fused,
      bm25: hit.lexical || 0,
    })
  }
  return results
    .sort((a, b) => b.fused - a.fused || b.score - a.score)
    .slice(0, top)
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
    // Ответ живёт в двух документах: разбор кандидатов и сравнение с Битрикс24.
    q: 'почему для задач выбрали Plane, а не Битрикс24',
    expect: ['docs/opensource-task-system.md', 'docs/bitrix24-crm.md'],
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
  // Считаем символы, а не байты: кириллица — два байта, и «3,8 МБ» дало бы
  // завышенную оценку токенов почти в полтора раза.
  const corpusChars = files.reduce((sum, rel) => sum + readFileSync(resolve(repo, rel), 'utf8').length, 0)
  const rows = []
  for (const item of QUESTIONS) {
    const started = Date.now()
    const results = await searchIndex(item.q, { index, top: 5 })
    const expects = Array.isArray(item.expect) ? item.expect : [item.expect]
    const rank = results.findIndex((r) => expects.includes(r.path))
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
  const out = { query: '', top: 5, lang: '', json: false, build: false, force: false, stats: false, check: false, bench: false, quiet: false, allowStale: false, repo: '', index: '' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--build') out.build = true
    else if (arg === '--force') out.force = true
    else if (arg === '--stats') out.stats = true
    else if (arg === '--check') out.check = true
    else if (arg === '--bench') out.bench = true
    else if (arg === '--json') out.json = true
    else if (arg === '--quiet') out.quiet = true
    else if (arg === '--allow-stale') out.allowStale = true
    else if (arg === '--repo') out.repo = argv[++i] ?? ''
    else if (arg === '--index') out.index = argv[++i] ?? ''
    else if (arg === '--query') out.query = argv[++i] ?? ''
    else if (arg === '--top') out.top = Number(argv[++i] ?? 5)
    else if (arg === '--lang') out.lang = argv[++i] ?? ''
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
    const { index, files, reused, embedded, reusedChunks } = await buildIndex({ repo, indexPath, force: args.force, log })
    const file = resolve(repo, indexPath)
    const chunks = Object.values(index.files).reduce((s, f) => s + f.chunks.length, 0)
    console.log(`индекс: ${files} файлов, ${chunks} фрагментов (новых ${embedded}, переиспользовано ${reused} файлов и ${reusedChunks} фрагментов)`)
    console.log(`файл: ${file}`)
    return 0
  }

  if (args.check) {
    const { index, reason } = readIndex(repo, indexPath)
    if (!index) {
      console.log(indexMissingText(reason))
      return 1
    }
    const scan = scanFreshness({ repo, indexPath, index })
    for (const rel of scan.missing) console.log(`нет: ${rel}`)
    for (const rel of scan.stale) console.log(`устарел: ${rel}`)
    for (const rel of scan.extra) console.log(`лишний: ${rel}`)
    if (existsSync(resolve(repo, partialPath(indexPath)))) {
      console.log(`незавершённая сборка: ${partialPath(indexPath)} — живой индекс не тронут`)
    }
    const lockLine = lockNotice(repo, indexPath)
    if (lockLine) console.log(lockLine)
    console.log(`индекс: ${scan.files} документов, расхождений ${scan.drift}`)
    return scan.drift ? 1 : 0
  }

  if (args.stats) {
    const { index, reason } = readIndex(repo, indexPath)
    if (!index) {
      console.log(indexMissingText(reason))
      return 1
    }
    const chunks = Object.values(index.files).reduce((s, f) => s + f.chunks.length, 0)
    const chars = Object.values(index.files).reduce((s, f) => s + f.chunks.reduce((c, ch) => c + ch.text.length, 0), 0)
    console.log(`модель: ${index.model} · файлов: ${Object.keys(index.files).length} · фрагментов: ${chunks}`)
    console.log(`объём фрагментов: ${(chars / 1e6).toFixed(2)} МБ ≈ ${estimateTokens(chars)} токенов`)
    const lockLine = lockNotice(repo, indexPath)
    if (lockLine) console.log(lockLine)
    console.log(`собран: ${index.builtAt} · файл: ${resolve(repo, indexPath)}`)
    if (existsSync(resolve(repo, partialPath(indexPath)))) console.log(`незавершённая сборка: ${partialPath(indexPath)}`)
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

  const { index, reason } = readIndex(repo, indexPath)
  if (!index) {
    console.error(indexMissingText(reason))
    return 2
  }
  const scan = scanFreshness({ repo, indexPath, index })
  const isStale = scan.drift > 0
  if (isStale) {
    const parts = []
    if (scan.missing.length) parts.push(`нет ${scan.missing.length}`)
    if (scan.stale.length) parts.push(`устарело ${scan.stale.length}`)
    if (scan.extra.length) parts.push(`лишних ${scan.extra.length}`)
    console.error(`предупреждение: индекс отстал от docs/ (${parts.join(', ')}) — пересоберите: node scripts/memory-search.mjs --build`)
  }
  if (args.lang && !isSupportedLanguage(args.lang)) { console.error('неизвестный --lang: ' + args.lang); return 2 }
  const results = await searchIndex(args.query, { index, top: args.top, ...(args.lang ? { lang: args.lang } : {}) })
  const exitCode = isStale && !args.allowStale ? EXIT_STALE : 0
  if (args.json) {
    console.log(JSON.stringify({
      query: args.query,
      lang: args.lang || null,
      results,
      stale: { files: scan.files, missing: scan.missing.length, stale: scan.stale.length, extra: scan.extra.length, drift: scan.drift },
    }, null, 2))
    return exitCode
  }
  results.forEach((r, i) => {
    console.log(`${i + 1}. ${r.path}:${r.line} [${r.lang}] (${r.score.toFixed(3)})`)
    console.log(`   ${snippet(r.text)}`)
  })
  return exitCode
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error('memory-search:', err.message)
    // Код 3 — «уже идёт сборка»: таймеру это не сбой, а нормальный случай.
    process.exit(String(err.message).includes('уже идёт сборка') ? 3 : 2)
  })
}

export {
  acquireLock,
  lockPath,
  partialPath,
  main,
  parseArgs,
  collectFiles,
  chunkText,
  embedTexts,
  buildIndex,
  searchIndex,
  bm25Chunks,
  cosine,
  topK,
  encodeVector,
  decodeVector,
  saveIndex,
  loadIndex,
  readIndex,
  indexMissingText,
  scanFreshness,
  pathWeight,
  estimateTokens,
  QUESTIONS,
  bench,
  INDEX_PATH,
  MODEL,
  CHUNK_CHARS,
  HISTORY_WEIGHT,
  EXIT_STALE,
}
