/**
 * Read-only memory health snapshot for Spiral UI.
 *
 * Four memory layers live in the project and are shown as separate tabs:
 * the semantic index (bge-m3 fragments), the knowledge map (dictionary
 * navigation), the session-history corpus (recall) and the light local FTS5
 * catalog. Only counts and timestamps leave this module; corpus text never does.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { checkMap } from '../../scripts/knowledge-map.mjs'
import { scanFreshness } from '../../scripts/memory-search.mjs'
import { collectFiles, INDEX_VERSION, CHUNK_CHARS } from '../../scripts/memory.mjs'
import { checkTranslations, languageSummary, readLanguageMap, readTranslationMap } from '../../scripts/lib/content-lang.mjs'

const STALE_INDEX_HOURS = 36
const WARN_INDEX_HOURS = 24
const STALE_MAP_HOURS = 168
const STALE_RECALL_HOURS = 24
const STALE_LOCAL_HOURS = 24
const HIT1_TARGET = 8
const HIT5_TARGET = 10
const defaultRecall = (root) => process.env.RECALL_OUT || join(root, '.cache', 'recall', 'corpus.tsv')
let recallCache = { file: '', mtimeMs: 0, size: 0, stats: null }

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function ageHours(value, now) {
  const ts = typeof value === 'number' ? value : Date.parse(value || '')
  if (!Number.isFinite(ts)) return null
  return Math.max(0, (now - ts) / 3600000)
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function hoursText(value) {
  if (value === null || value === undefined) return '—'
  return `${round1(value)} ч`
}

function toneFresh(age, limit) {
  if (age === null) return 'neutral'
  if (age <= limit * (2 / 3)) return 'ok'
  if (age <= limit) return 'warn'
  return 'bad'
}

function sumChunks(files) {
  return Object.values(files || {}).reduce((sum, item) => sum + (Array.isArray(item?.chunks) ? item.chunks.length : 0), 0)
}

function averageShare(rings) {
  const list = (rings || []).map((ring) => Number(ring?.share)).filter(Number.isFinite)
  if (!list.length) return null
  const value = list.reduce((sum, item) => sum + item, 0) / list.length
  return Math.max(0, Math.min(1, value))
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return Boolean(err && err.code === 'EPERM')
  }
}

function lockInfo(lockFile, now) {
  if (!existsSync(lockFile)) return null
  const holder = readJson(lockFile) || {}
  const pid = Number(holder.pid) || null
  const age = ageHours(holder.at, now)
  return {
    pid,
    at: holder.at || '',
    age,
    alive: pidAlive(pid),
    text: `${pid ? `pid ${pid}` : 'pid ?'} · ${pidAlive(pid) ? 'жив' : 'не найден'}${age === null ? '' : ` · ${hoursText(age)}`}`,
  }
}

function readMemoryHistory(root) {
  const data = readJson(join(root, 'var', 'state', 'memory-health.json'))
  return Array.isArray(data?.runs) ? data.runs.slice(-30) : []
}

function trendFor(typeId, history) {
  const points = []
  const at = []
  for (const run of history) {
    const item = run?.types?.[typeId]
    const share = Number(item?.share)
    if (!Number.isFinite(share)) continue
    points.push(Math.round(Math.max(0, Math.min(1, share)) * 100))
    at.push(run.at || '')
  }
  return points.length ? { label: 'здоровье слоя, %', unit: '%', points, at } : null
}


function knowledgeMap(root, now) {
  const file = join(root, 'docs', 'knowledge-map.md')
  if (!existsSync(file)) {
    return {
      id: 'map',
      title: 'Карта знаний',
      question: '«где у нас про X» по словарю',
      command: 'node scripts/knowledge-map.mjs --check',
      status: 'missing',
      center: { label: 'карта', value: '—' },
      rings: [],
      stats: [
        { label: 'Файл', value: 'docs/knowledge-map.md не найден' },
      ],
      tables: [
        { label: 'Файл карты', value: 'docs/knowledge-map.md не найден' },
        { label: 'Целостность', value: 'нет файла' },
      ],
      telemetry: [
        { label: 'Проверка', value: 'node scripts/knowledge-map.mjs --check' },
        { label: 'Догон', value: 'node scripts/knowledge-map.mjs --write' },
      ],
      notes: [],
      staleFiles: [],
      trend: null,
      history: [],
    }
  }
  const text = readFileSync(file, 'utf8')
  let check = null
  try {
    check = checkMap(root, text)
  } catch (err) {
    check = { ok: false, rows: 0, docs: 0, problems: [`карта не читается: ${err instanceof Error ? err.message : String(err)}`] }
  }
  const rows = Number(check?.rows) || 0
  const docs = Number(check?.docs) || 0
  const problems = Array.isArray(check?.problems) ? check.problems : []
  const age = ageHours(statSync(file).mtimeMs, now)
  const coverage = docs > 0 ? Math.min(1, rows / docs) : 0
  const status = !check?.ok ? 'warn' : age !== null && age > STALE_MAP_HOURS ? 'warn' : 'ok'
  return {
    id: 'map',
    title: 'Карта знаний',
    question: '«где у нас про X» по словарю',
    command: 'node scripts/knowledge-map.mjs --check',
    status,
    center: { label: 'покрытие', value: `${rows}/${docs}` },
    updatedAt: new Date(statSync(file).mtimeMs).toISOString(),
    rings: [
      { label: 'покрытие', value: `${rows}/${docs}`, share: coverage, tone: check?.ok ? 'ok' : 'warn' },
      { label: 'свежесть', value: hoursText(age), share: age === null ? 0 : Math.max(0, 1 - age / STALE_MAP_HOURS), tone: toneFresh(age, STALE_MAP_HOURS) },
    ],
    stats: [
      { label: 'Строк в карте', value: String(rows) },
      { label: 'Документов в docs', value: String(docs) },
      { label: 'Расхождений', value: String(problems.length) },
      { label: 'Обновлена', value: `${hoursText(age)} назад` },
    ],
    tables: [
      { label: 'Файл карты', value: `docs/knowledge-map.md · ${round1(statSync(file).size / 1024)} КБ` },
      { label: 'Строк / документов', value: `${rows} / ${docs}` },
      { label: 'Расхождений', value: String(problems.length) },
      { label: 'Свежесть', value: `${hoursText(age)} из ${STALE_MAP_HOURS} ч` },
      { label: 'Целостность', value: check?.ok ? 'ok' : 'есть расхождения' },
    ],
    telemetry: [
      { label: 'Обновлена', value: `${hoursText(age)} назад` },
      { label: 'Проверка', value: 'node scripts/knowledge-map.mjs --check' },
      { label: 'Догон', value: 'node scripts/knowledge-map.mjs --write' },
    ],
    notes: problems.slice(0, 30),
    staleFiles: problems.slice(0, 12).map((problem) => {
      const at = problem.indexOf(': ')
      const kind = at >= 0 ? problem.slice(0, at) : 'расхождение'
      const rest = at >= 0 ? problem.slice(at + 2) : problem
      return { kind, path: rest.split(' (')[0].trim() }
    }),
    trend: null,
    history: [],
  }
}

function semanticIndex(root, now) {
  const indexFile = join(root, '.cache', 'memory-index.json')
  const lockFile = `${indexFile}.lock`
  const partialFile = `${indexFile}.partial`
  const building = existsSync(lockFile)
  const partialMb = existsSync(partialFile) ? round1(statSync(partialFile).size / 1048576) : null
  const index = readJson(indexFile)
  const state = readJson(join(root, 'docs', 'spiral', 'state.json'))
  const runtime = readJson(join(root, 'var', 'state', 'memory.json'))
  const latest = state?.memory?.latest || null
  const expanded = state?.memory_expanded?.latest || null
  const runs = Array.isArray(state?.memory?.runs) ? state.memory.runs.slice(-6).reverse() : []
  const lock = lockInfo(lockFile, now)
  const partial = existsSync(partialFile) ? readJson(partialFile) : null
  const partialBuiltAt = partial?.builtAt || ''
  const partialFiles = partial?.files && typeof partial.files === 'object' ? Object.keys(partial.files).length : null

  if (!index || typeof index !== 'object') {
    return {
      id: 'vector',
      title: 'Смысловой индекс',
      question: '«где мы это обсуждали» по смыслу (bge-m3)',
      command: 'node scripts/memory-search.mjs --check',
      status: building ? 'building' : 'missing',
      center: { label: 'индекс', value: building ? '…' : '—' },
      rings: [],
      stats: [
        { label: 'Индекс', value: building ? 'идёт сборка' : 'не собран' },
        ...(building ? [{ label: 'Записано', value: partialMb === null ? '—' : `${partialMb} МБ` }] : []),
        ...(latest ? [{ label: 'Hit@1', value: `${latest.hit1}/${latest.questions}` }, { label: 'Hit@5', value: `${latest.hit5}/${latest.questions}` }] : []),
      ],
      tables: [
        { label: 'Файл индекса', value: '.cache/memory-index.json не найден' },
        { label: 'Partial', value: partialMb === null ? '—' : `${partialMb} МБ` },
        { label: 'Замок сборки', value: lock ? lock.text : 'свободен' },
      ],
      telemetry: [
        { label: 'Сборка', value: building ? 'идёт' : 'не идёт' },
        { label: 'Догон', value: 'node scripts/memory-search.mjs --build' },
      ],
      notes: [],
      staleFiles: [],
      trend: null,
      history: runs,
    }
  }

  const files = index.files && typeof index.files === 'object' ? index.files : {}
  const fileCount = Object.keys(files).length
  const chunks = sumChunks(files)
  const bytes = statSync(indexFile).size
  const age = ageHours(index.builtAt, now)
  let drift = null
  let scanFiles = null
  let staleFiles = []
  try {
    const scan = scanFreshness({ repo: root, index })
    if (scan) {
      scanFiles = scan.files
      staleFiles = [
        ...scan.missing.map((path) => ({ kind: 'нет', path })),
        ...scan.stale.map((path) => ({ kind: 'устарел', path })),
        ...scan.extra.map((path) => ({ kind: 'лишний', path })),
      ].slice(0, 12)
      drift = {
        files: scan.files,
        missing: scan.missing.length,
        stale: scan.stale.length,
        extra: scan.extra.length,
        total: scan.drift,
      }
    }
  } catch {
    drift = null
    scanFiles = null
    staleFiles = []
  }
  const freshOk = age !== null && age <= STALE_INDEX_HOURS
  const hit1Ok = Boolean(latest && latest.hit1 >= HIT1_TARGET)
  const hit5Ok = Boolean(latest && latest.hit5 >= HIT5_TARGET)
  const driftOk = drift !== null && drift.total === 0
  const bad = !freshOk || (latest && !hit5Ok)
  const warn = building || !driftOk || !hit1Ok || !latest || (age !== null && age > WARN_INDEX_HOURS)
  const status = bad ? 'bad' : warn ? 'warn' : 'ok'
  const driftShare = drift && drift.files > 0 ? Math.max(0, 1 - drift.total / drift.files) : 0
  const freshShare = age === null ? 0 : Math.max(0, 1 - age / STALE_INDEX_HOURS)
  const totalFiles = scanFiles ?? fileCount
  const progress = building && partialFiles !== null && totalFiles > 0 ? Math.min(100, Math.round((partialFiles / totalFiles) * 100)) : null
  const lockMinutes = lock && lock.age !== null ? lock.age * 60 : null
  const etaMinutes = building && progress !== null && progress > 0 && progress < 100 && lockMinutes !== null
    ? Math.max(0, (lockMinutes * (100 - progress)) / progress)
    : null
  const stats = [
    { label: 'Модель', value: `${index.model || '—'} · v${index.version ?? '—'} · ${index.chunkChars ?? '—'} симв.` },
    { label: 'Документов', value: String(fileCount) },
    { label: 'Фрагментов', value: String(chunks) },
    { label: 'Размер индекса', value: `${round1(bytes / 1048576)} МБ` },
    { label: 'Собран', value: index.builtAt ? `${index.builtAt.replace('T', ' ').slice(0, 16)} UTC (${hoursText(age)} назад)` : '—' },
    {
      label: 'Дрейф',
      value: drift
        ? `${drift.total} файлов (нет ${drift.missing}, устарело ${drift.stale}, лишних ${drift.extra})`
        : 'нет данных',
    },
    { label: 'Hit@1 (smoke)', value: latest ? `${latest.hit1}/${latest.questions}` : 'нет замера' },
    { label: 'Hit@5 (smoke)', value: latest ? `${latest.hit5}/${latest.questions}` : 'нет замера' },
    { label: 'MRR', value: latest ? String(latest.mrr) : '—' },
    { label: 'Токенов на вопрос', value: latest ? `~${latest.tokens_per_query}` : '—' },
    {
      label: 'Набор B (30+3)',
      value: expanded
        ? `Hit@1 ${expanded.hit1}/${expanded.questions} · Hit@5 ${expanded.hit5}/${expanded.questions} · MRR ${expanded.mrr}`
        : 'нет замера',
    },
    {
      label: 'Таймер',
      value: runtime
        ? `код ${runtime.code ?? '—'} · ${runtime.durationSec ?? '?'} с · ${String(runtime.finishedAt || '—').replace('T', ' ').slice(0, 16)}`
        : 'не писал состояние',
    },
    { label: 'Сборка', value: building ? `идёт${partialMb === null ? '' : ` (${partialMb} МБ записано)`}` : 'не идёт' },
  ]
  const tables = [
    { label: 'Файл индекса', value: `.cache/memory-index.json · ${round1(bytes / 1048576)} МБ` },
    { label: 'Целостность JSON', value: `читается · v${index.version ?? '—'}` },
    { label: 'Схема', value: `${index.model || '—'} · ${index.chunkChars ?? '—'} симв.` },
    { label: 'Записей', value: `${fileCount} файлов · ${chunks} фрагментов` },
    { label: 'Дрейф', value: drift ? `${drift.total} файлов (нет ${drift.missing}, устарело ${drift.stale}, лишних ${drift.extra})` : 'нет данных' },
    { label: 'Замок сборки', value: lock ? lock.text : 'свободен' },
  ]
  const telemetry = [
    { label: 'Сборка', value: building ? 'идёт' : 'не идёт' },
    { label: 'Прогресс', value: progress === null ? '—' : `${partialFiles}/${totalFiles} (${progress}%)` },
    { label: 'ETA (оценка)', value: etaMinutes === null ? '—' : `${Math.ceil(etaMinutes)} мин` },
    { label: 'Partial', value: partialMb === null ? '—' : `${partialMb} МБ${partialBuiltAt ? ' · ' + partialBuiltAt.replace('T', ' ').slice(0, 16) : ''}` },
    { label: 'Последний таймер', value: runtime ? `код ${runtime.code ?? '—'} · ${runtime.durationSec ?? '?'} с · ${String(runtime.finishedAt || '—').replace('T', ' ').slice(0, 16)}` : 'не писал состояние' },
  ]

  const notes = []
  if (building) notes.push('Идёт сборка индекса: живой поиск пока отвечает по прошлому снимку, новый подменится одним rename.')
  else if (!driftOk) notes.push(`Индекс отстал на ${drift?.total ?? '?'} файлов — пересборка: node scripts/memory-search.mjs --build (ночной таймер 04:20).`)
  if (!latest) notes.push('Замер качества ещё не писался: node scripts/memory-quality.mjs --write --update-state.')
  else if (!hit1Ok) notes.push(`Hit@1 ниже цели ${HIT1_TARGET}/${latest.questions}: прогон node scripts/memory-quality.mjs покажет промахи.`)

  return {
    id: 'vector',
    title: 'Смысловой индекс',
    question: '«где мы это обсуждали» по смыслу (bge-m3)',
    command: 'node scripts/memory-search.mjs --check',
    status,
    center: { label: 'Hit@1', value: latest ? `${latest.hit1}/${latest.questions}` : '—' },
    updatedAt: index.builtAt || '',
    rings: [
      { label: 'свежесть', value: `${hoursText(age)} из ${STALE_INDEX_HOURS} ч`, share: freshShare, tone: toneFresh(age, STALE_INDEX_HOURS) },
      {
        label: 'дрейф',
        value: drift ? `${drift.total} расхождений` : '—',
        share: driftShare,
        tone: drift === null ? 'neutral' : driftOk ? 'ok' : 'warn',
      },
      {
        label: 'Hit@1',
        value: latest ? `${latest.hit1}/${latest.questions}` : '—',
        share: latest && latest.questions ? Math.max(0, Math.min(1, latest.hit1 / latest.questions)) : 0,
        tone: latest ? (hit1Ok ? 'ok' : 'warn') : 'neutral',
      },
    ],
    stats,
    notes,
    tables,
    telemetry,
    staleFiles,
    trend: null,
    history: runs,
    expanded,
  }
}

function sessionHistory(root, now, recallPath) {
  const file = recallPath || defaultRecall(root)
  if (!existsSync(file)) {
    return {
      id: 'recall',
      title: 'История сессий',
      question: '«что мы говорили» в журналах сессий',
      command: 'node scripts/recall.mjs --stats',
      status: 'missing',
      center: { label: 'выжимка', value: '—' },
      rings: [],
      stats: [{ label: 'Выжимка', value: 'не найдена (соберите: node scripts/recall.mjs --build)' }],
      notes: [`Выжимка лежит в ${file} (права 600); сюда попадают только счётчики.`],
      tables: [
        { label: 'Файл выжимки', value: `${file} не найден` },
        { label: 'Хранилище', value: file.startsWith('/tmp/') ? '/tmp — не переживает рестарт DSH' : 'постоянный путь' },
      ],
      telemetry: [
        { label: 'Сборка', value: 'node scripts/recall.mjs --build' },
        { label: 'Свежесть', value: '—' },
      ],
      staleFiles: [{ kind: 'нет', path: file }],
      trend: null,
      history: [],
    }
  }
  const stat = statSync(file)
  const age = ageHours(stat.mtimeMs, now)
  const bytes = stat.size
  if (!recallCache.stats || recallCache.file !== file || recallCache.mtimeMs !== stat.mtimeMs || recallCache.size !== bytes) {
    let text = ''
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      text = ''
    }
    const lines = text.split('\n').filter(Boolean)
    const dates = []
    const sessions = new Set()
    let questions = 0
    let answers = 0
    for (const line of lines) {
      const parts = line.split('\t')
      if (parts[0]) dates.push(parts[0])
      if (parts[1]) sessions.add(parts[1])
      if (parts[2] === 'Q') questions += 1
      else if (parts[2] === 'A') answers += 1
    }
    dates.sort()
    recallCache = {
      file,
      mtimeMs: stat.mtimeMs,
      size: bytes,
      stats: { replies: lines.length, sessions: sessions.size, questions, answers, from: dates[0] || '', to: dates[dates.length - 1] || '' },
    }
  }
  const { replies, sessions, questions, answers, from, to } = recallCache.stats
  const status = age !== null && age > STALE_RECALL_HOURS ? 'warn' : 'ok'
  return {
    id: 'recall',
    title: 'История сессий',
    question: '«что мы говорили» в журналах сессий',
    command: 'node scripts/recall.mjs --stats',
    status,
    center: { label: 'сессий', value: String(sessions) },
    updatedAt: new Date(stat.mtimeMs).toISOString(),
    rings: [
      { label: 'свежесть выжимки', value: `${hoursText(age)} из ${STALE_RECALL_HOURS} ч`, share: age === null ? 0 : Math.max(0, 1 - age / STALE_RECALL_HOURS), tone: toneFresh(age, STALE_RECALL_HOURS) },
      { label: 'вопросы', value: `${questions} из ${replies}`, share: replies ? questions / replies : 0, tone: 'neutral' },
    ],
    stats: [
      { label: 'Реплик', value: String(replies) },
      { label: 'Сессий', value: String(sessions) },
      { label: 'Вопросов / ответов', value: `${questions} / ${answers}` },
      { label: 'Период', value: from ? `${from} … ${to}` : '—' },
      { label: 'Размер выжимки', value: `${round1(bytes / 1048576)} МБ` },
      { label: 'Обновлена', value: `${hoursText(age)} назад` },
    ],
    tables: [
      { label: 'Файл выжимки', value: `${file} · ${round1(bytes / 1048576)} МБ` },
      { label: 'Хранилище', value: file.startsWith('/tmp/') && !file.startsWith(join(root, '.cache')) ? '/tmp — эфемерно, после рестарта DSH пропадёт' : 'постоянный путь' },
      { label: 'Разобрано строк Q/A', value: `${questions + answers} из ${replies}` },
      { label: 'Свежесть', value: `${hoursText(age)} из ${STALE_RECALL_HOURS} ч` },
    ],
    telemetry: [
      { label: 'Период', value: from ? `${from} … ${to}` : '—' },
      { label: 'Сборка', value: 'node scripts/recall.mjs --build' },
      { label: 'Доступ', value: 'только счётчики, без текста' },
    ],
    notes: [
      `Выжимка лежит в ${file} (права 600); сюда попадают только счётчики, без текста разговоров.`,
      status === 'warn' ? 'Выжимка старше суток — при следующем запросе recall обновится сама или: node scripts/recall.mjs --build.' : '',
    ].filter(Boolean),
    staleFiles: status === 'warn' ? [{ kind: 'устарела', path: file }] : [],
    trend: null,
    history: [],
  }
}

function localMemory(root, now, { localIndexPath } = {}) {
  const file = localIndexPath || join(root, '.cache', 'memory', 'memory.sqlite')
  const base = {
    id: 'local',
    title: 'Лёгкая память',
    question: '«где про X» без модели: SQLite FTS5/BM25',
    command: 'node scripts/memory.mjs --stats',
  }
  if (!existsSync(file)) {
    return {
      ...base,
      status: 'missing',
      center: { label: 'фрагментов', value: '—' },
      rings: [],
      stats: [{ label: 'Индекс', value: 'не собран (node scripts/memory.mjs --build)' }],
      notes: ['Лёгкий каталог: SQLite FTS5/BM25, без Ollama, сети и модели; индекс .cache/memory/memory.sqlite (права 600).'],
      tables: [
        { label: 'Файл SQLite', value: '.cache/memory/memory.sqlite не найден' },
        { label: 'Схема', value: `FTS5 · v${INDEX_VERSION} · ${CHUNK_CHARS} симв.` },
      ],
      telemetry: [
        { label: 'Сборка', value: 'node scripts/memory.mjs --build' },
        { label: 'Доступ', value: 'read-only' },
      ],
      staleFiles: [],
      trend: null,
      history: [],
      counts: { files: 0, chunks: 0, drift: 0 },
    }
  }
  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
  } catch (err) {
    return {
      ...base,
      status: 'bad',
      center: { label: 'фрагментов', value: '—' },
      rings: [],
      stats: [{ label: 'Ошибка чтения', value: err instanceof Error ? err.message : String(err) }],
      notes: ['Не удалось открыть .cache/memory/memory.sqlite (возможно, идёт сборка).'],
      tables: [
        { label: 'Файл SQLite', value: '.cache/memory/memory.sqlite не читается' },
        { label: 'Ошибка', value: err instanceof Error ? err.message : String(err) },
      ],
      telemetry: [
        { label: 'Сборка', value: 'node scripts/memory.mjs --build' },
        { label: 'Доступ', value: 'read-only' },
      ],
      staleFiles: [],
      trend: null,
      history: [],
      counts: { files: 0, chunks: 0, drift: 0 },
    }
  }
  try {
    const meta = new Map(db.prepare('SELECT key, value FROM meta').all().map((row) => [row.key, row.value]))
    const builtAt = meta.get('builtAt') || ''
    const version = meta.get('version') || '—'
    const rows = db.prepare('SELECT path, mtime, size FROM files').all()
    const known = new Map(rows.map((row) => [row.path, row]))
    const chunkRows = db.prepare('SELECT source, count(*) AS c FROM memory_fts GROUP BY source').all()
    const sources = Object.fromEntries(chunkRows.map((row) => [row.source, Number(row.c) || 0]))
    const totalChunks = chunkRows.reduce((sum, row) => sum + Number(row.c || 0), 0)
    let current = []
    try {
      current = collectFiles(root)
    } catch {
      current = []
    }
    const missingPaths = []
    const stalePaths = []
    const extraPaths = []
    for (const rel of current) {
      const row = known.get(rel)
      if (!row) {
        missingPaths.push(rel)
        continue
      }
      try {
        const st = statSync(join(root, rel))
        if (Number(row.size) !== st.size || Number(row.mtime) !== Math.floor(st.mtimeMs)) stalePaths.push(rel)
      } catch {
        missingPaths.push(rel)
      }
    }
    const currentSet = new Set(current)
    for (const rel of known.keys()) if (!currentSet.has(rel)) extraPaths.push(rel)
    const missing = missingPaths.length
    const stale = stalePaths.length
    const extra = extraPaths.length
    const drift = missing + stale + extra
    const staleFiles = [
      ...missingPaths.map((path) => ({ kind: 'нет', path })),
      ...stalePaths.map((path) => ({ kind: 'устарел', path })),
      ...extraPaths.map((path) => ({ kind: 'лишний', path })),
    ].slice(0, 12)
    const bytes = statSync(file).size
    const age = ageHours(builtAt, now)
    const driftShare = rows.length ? Math.max(0, 1 - drift / rows.length) : 0
    const pageCount = Number(db.prepare('PRAGMA page_count').get()?.page_count) || 0
    const pageSize = Number(db.prepare('PRAGMA page_size').get()?.page_size) || 0
    const freePages = Number(db.prepare('PRAGMA freelist_count').get()?.freelist_count) || 0
    let quickCheck = '—'
    try {
      const quickRows = db.prepare('PRAGMA quick_check').all()
      quickCheck = quickRows.length === 1 && Object.values(quickRows[0])[0] === 'ok'
        ? 'ok'
        : quickRows.map((row) => String(Object.values(row)[0])).join('; ').slice(0, 160)
    } catch (err) {
      quickCheck = `ошибка: ${err instanceof Error ? err.message : String(err)}`
    }
    const orphans = Number(db.prepare("SELECT count(*) AS c FROM memory_fts WHERE source IN ('docs','inbox','root') AND path NOT IN (SELECT path FROM files)").get()?.c) || 0
    const duplicates = Number(db.prepare('SELECT count(*) AS c FROM (SELECT source, path, line FROM memory_fts GROUP BY source, path, line HAVING count(*) > 1)').get()?.c) || 0
    const schemaOk = String(version) === String(INDEX_VERSION)
    const freeShare = pageCount ? freePages / pageCount : 0
    const quickOk = quickCheck === 'ok'
    const vacuumText = freeShare > 0.2 ? `рекомендуется (свободно ${Math.round(freeShare * 100)}%)` : 'не нужен'
    const status = (age !== null && age > STALE_LOCAL_HOURS) || (rows.length > 0 && drift > rows.length * 0.25) || !quickOk
      ? 'bad'
      : (drift > 0 || !builtAt || !schemaOk) ? 'warn' : 'ok'
    const notes = []
    if (drift > 0) notes.push(`Лёгкий каталог отстал на ${drift} файлов — пересборка: node scripts/memory.mjs --build.`)
    if (!builtAt || (age !== null && age > STALE_LOCAL_HOURS)) notes.push('Каталог старше суток — следующий запрос или сборка обновит его.')
    if (!schemaOk) notes.push(`Версия схемы индекса v${version}, ожидается v${INDEX_VERSION} — пересборка: node scripts/memory.mjs --build.`)
    if (!quickOk) notes.push(`quick_check: ${quickCheck}`)
    if (orphans || duplicates) notes.push(`В таблице FTS5: сирот ${orphans}, дублей ${duplicates}.`)
    if (freeShare > 0.2) notes.push('Много свободных страниц SQLite — полезен optimize/VACUUM вне снимка.')
    notes.push('Лёгкий каталог: SQLite FTS5/BM25, без Ollama, сети и модели; в снимок идут только счётчики.')
    return {
      ...base,
      status,
      center: { label: 'фрагментов', value: String(totalChunks) },
      updatedAt: builtAt,
      rings: [
        {
          label: 'свежесть',
          value: builtAt ? `${hoursText(age)} из ${STALE_LOCAL_HOURS} ч` : '—',
          share: age === null ? 0 : Math.max(0, 1 - age / STALE_LOCAL_HOURS),
          tone: toneFresh(age, STALE_LOCAL_HOURS),
        },
        { label: 'дрейф', value: `${drift} расхождений`, share: driftShare, tone: drift === 0 ? 'ok' : 'warn' },
      ],
      stats: [
        { label: 'Модель', value: `fts5-bm25 · v${version} · ${CHUNK_CHARS} симв.` },
        { label: 'Документов', value: String(rows.length) },
        { label: 'Фрагментов', value: String(totalChunks) },
        { label: 'Размер индекса', value: `${round1(bytes / 1048576)} МБ` },
        { label: 'Собран', value: builtAt ? `${builtAt.replace('T', ' ').slice(0, 16)} UTC (${hoursText(age)} назад)` : '—' },
        { label: 'Дрейф', value: `${drift} файлов (нет ${missing}, устарело ${stale}, лишних ${extra})` },
        { label: 'Источники', value: `docs ${sources.docs || 0} · inbox ${sources.inbox || 0} · карта ${sources.map || 0} · recall ${sources.recall || 0} · root ${sources.root || 0}` },
        { label: 'Recall в каталоге', value: `${sources.recall || 0} реплик` },
      ],
      tables: [
        { label: 'Файл SQLite', value: `.cache/memory/memory.sqlite · ${round1(bytes / 1048576)} МБ` },
        { label: 'Схема', value: `FTS5 · v${version}${schemaOk ? '' : ` (ожидается v${INDEX_VERSION})`} · ${CHUNK_CHARS} симв.` },
        { label: 'Целостность (quick_check)', value: quickCheck },
        { label: 'Страницы', value: `${pageCount} × ${pageSize} Б · свободно ${Math.round(freeShare * 100)}%` },
        { label: 'Строк', value: `FTS ${totalChunks} · files ${rows.length}` },
        { label: 'Сироты / дубли', value: `${orphans} / ${duplicates}` },
        { label: 'VACUUM / optimize', value: vacuumText },
        { label: 'Источники', value: `docs ${sources.docs || 0} · inbox ${sources.inbox || 0} · карта ${sources.map || 0} · recall ${sources.recall || 0} · root ${sources.root || 0}` },
        { label: 'Recall в каталоге', value: `${sources.recall || 0} реплик` },
      ],
      telemetry: [
        { label: 'Сборка', value: 'node scripts/memory.mjs --build' },
        { label: 'Доступ', value: 'read-only, снимок 30 с' },
        { label: 'Собран', value: builtAt ? `${builtAt.replace('T', ' ').slice(0, 16)} UTC (${hoursText(age)} назад)` : '—' },
      ],
      notes,
      staleFiles,
      trend: null,
      history: [],
      counts: { files: rows.length, chunks: totalChunks, drift, orphans, duplicates },
    }
  } catch (err) {
    return {
      ...base,
      status: 'bad',
      center: { label: 'фрагментов', value: '—' },
      rings: [],
      stats: [{ label: 'Ошибка чтения', value: err instanceof Error ? err.message : String(err) }],
      notes: ['Не удалось прочитать .cache/memory/memory.sqlite (возможно, идёт сборка).'],
      tables: [
        { label: 'Файл SQLite', value: '.cache/memory/memory.sqlite не читается' },
        { label: 'Ошибка', value: err instanceof Error ? err.message : String(err) },
      ],
      telemetry: [
        { label: 'Сборка', value: 'node scripts/memory.mjs --build' },
        { label: 'Доступ', value: 'read-only' },
      ],
      staleFiles: [],
      trend: null,
      history: [],
      counts: { files: 0, chunks: 0, drift: 0 },
    }
  } finally {
    try { db.close() } catch { /* уже закрыта */ }
  }
}

function healthChecks(map, vector, recall, local, now) {
  const vectorIndex = vector.id === 'vector' && vector.updatedAt ? vector : null
  const latest = vectorIndex && vector.stats.some((s) => s.label === 'Hit@1 (smoke)') ? readLatestFromStats(vector) : null
  const fresh = vectorIndex ? ageHours(vectorIndex.updatedAt, now) : null
  const driftLine = vectorIndex ? vector.stats.find((s) => s.label === 'Дрейф')?.value || '' : ''
  const driftMatch = /^(\d+)/.exec(driftLine)
  const drift = driftMatch ? Number(driftMatch[1]) : null
  const rowsLine = map.stats.find((s) => s.label === 'Строк в карте')?.value || '0'
  const docsLine = map.stats.find((s) => s.label === 'Документов в docs')?.value || '0'
  const problemsLine = map.stats.find((s) => s.label === 'Расхождений')?.value || '0'
  const recallReplies = recall.stats.find((s) => s.label === 'Реплик')?.value
  const recallAge = recall.updatedAt ? ageHours(recall.updatedAt, now) : null
  return [
    {
      id: 'fresh',
      label: 'Свежесть индекса',
      value: fresh === null ? 'нет данных' : hoursText(fresh),
      target: `≤ ${STALE_INDEX_HOURS} ч`,
      ok: fresh !== null && fresh <= STALE_INDEX_HOURS,
      critical: true,
      command: 'node scripts/memory-search.mjs --build',
    },
    {
      id: 'drift',
      label: 'Дрейф индекса',
      value: drift === null ? 'нет данных' : `${drift} файлов`,
      target: '0 файлов',
      ok: drift === 0,
      critical: false,
      command: 'node scripts/memory-search.mjs --build',
    },
    {
      id: 'hit1',
      label: 'Hit@1 (smoke)',
      value: latest ? `${latest.hit1}/${latest.questions}` : 'нет замера',
      target: `≥ ${HIT1_TARGET}/12`,
      ok: Boolean(latest && latest.hit1 >= HIT1_TARGET),
      critical: false,
      command: 'node scripts/memory-quality.mjs',
    },
    {
      id: 'hit5',
      label: 'Hit@5 (smoke)',
      value: latest ? `${latest.hit5}/${latest.questions}` : 'нет замера',
      target: `≥ ${HIT5_TARGET}/12`,
      ok: Boolean(latest && latest.hit5 >= HIT5_TARGET),
      critical: true,
      command: 'node scripts/memory-quality.mjs',
    },
    {
      id: 'map',
      label: 'Карта знаний',
      value: `${rowsLine}/${docsLine}`,
      target: 'полное покрытие',
      ok: map.status === 'ok' && problemsLine === '0',
      critical: false,
      command: 'node scripts/knowledge-map.mjs --write',
    },
    {
      id: 'recall',
      label: 'История сессий',
      value: recallReplies ? `${recallReplies} реплик` : 'нет выжимки',
      target: `выжимка ≤ ${STALE_RECALL_HOURS} ч`,
      ok: recall.status === 'ok',
      critical: false,
      command: 'node scripts/recall.mjs --build',
    },
    {
      id: 'local',
      label: 'Лёгкая память',
      value: local.status === 'missing' ? 'нет индекса' : `${local.counts.files} файлов, ${local.counts.chunks} фрагментов`,
      target: `индекс ≤ ${STALE_LOCAL_HOURS} ч, дрейф 0`,
      ok: local.status === 'ok',
      critical: false,
      command: 'node scripts/memory.mjs --build',
    },
  ]
}

function readLatestFromStats(vector) {
  const hit1 = vector.stats.find((s) => s.label === 'Hit@1 (smoke)')?.value || ''
  const hit5 = vector.stats.find((s) => s.label === 'Hit@5 (smoke)')?.value || ''
  const parse = (value) => {
    const m = /^(\d+)\/(\d+)$/.exec(value)
    return m ? { hit: Number(m[1]), questions: Number(m[2]) } : null
  }
  const a = parse(hit1)
  const b = parse(hit5)
  if (!a || !b) return null
  return { hit1: a.hit, hit5: b.hit, questions: a.questions }
}

function healthRings(vector, now) {
  if (!vector.updatedAt) {
    return [
      { label: 'свежесть индекса', value: 'нет данных', share: 0, tone: 'neutral' },
      { label: 'Hit@1', value: '—', share: 0, tone: 'neutral' },
      { label: 'Hit@5', value: '—', share: 0, tone: 'neutral' },
    ]
  }
  const fresh = ageHours(vector.updatedAt, now)
  const latest = vector.stats.some((s) => s.label === 'Hit@1 (smoke)') ? readLatestFromStats(vector) : null
  const hit1Share = latest && latest.questions ? Math.max(0, Math.min(1, latest.hit1 / latest.questions)) : 0
  const hit5Share = latest && latest.questions ? Math.max(0, Math.min(1, latest.hit5 / latest.questions)) : 0
  return [
    {
      label: 'свежесть индекса',
      value: `${hoursText(fresh)} из ${STALE_INDEX_HOURS} ч`,
      share: fresh === null ? 0 : Math.max(0, 1 - fresh / STALE_INDEX_HOURS),
      tone: toneFresh(fresh, STALE_INDEX_HOURS),
    },
    {
      label: 'Hit@1',
      value: latest ? `${latest.hit1}/${latest.questions}` : '—',
      share: hit1Share,
      tone: latest ? (latest.hit1 >= HIT1_TARGET ? 'ok' : 'warn') : 'neutral',
    },
    {
      label: 'Hit@5',
      value: latest ? `${latest.hit5}/${latest.questions}` : '—',
      share: hit5Share,
      tone: latest ? (latest.hit5 >= HIT5_TARGET ? 'ok' : 'warn') : 'neutral',
    },
  ]
}

/** Read-only snapshot for the Memory tab. Paths exist for tests. */
/** P3: язык контента и пометки переводов (счётчики и строки реестра, без текстов). */
export function contentLanguage(root, now = Date.now()) {
  const langMap = readLanguageMap(join(root, '.cache', 'content-lang.json'))
  const summary = languageSummary(langMap)
  const translationMap = readTranslationMap(join(root, '.cache', 'content-translations.json'))
  const check = checkTranslations(translationMap, root)
  const staleByKey = new Map(check.stale.map((item) => [item.key, item.reasons]))
  const missingSet = new Set(check.missing)
  const translationRows = Object.entries(translationMap.items || {}).map(([key, item]) => {
    const status = missingSet.has(key) ? 'missing' : staleByKey.has(key) ? 'stale' : 'ok'
    return {
      key,
      source: item.source,
      translation: item.translation,
      lang: item.lang,
      status,
      reasons: staleByKey.get(key) || [],
      markedAt: item.markedAt || null,
    }
  }).sort((a, b) => String(b.markedAt || '').localeCompare(String(a.markedAt || '')))
  const bad = check.missing.length + check.stale.length
  const notes = []
  if (!langMap.scannedAt) notes.push('Язык контента ещё не сканировался: node scripts/content-lang.mjs --scan')
  if (check.checked === 0) notes.push('Помеченных переводов пока нет: node scripts/content-lang.mjs --mark-translation <source> --translation <file> --lang en')
  if (check.stale.length) notes.push('Устарели переводы: ' + check.stale.map((x) => x.key + ' (' + x.reasons.join(',') + ')').join('; '))
  if (check.missing.length) notes.push('Пропали файлы переводов: ' + check.missing.join(', '))
  return {
    id: 'content-lang',
    title: 'Язык контента',
    question: 'Сколько документов на ru/en/zh/mixed/und и не устарели ли пометки переводов?',
    status: bad ? 'warn' : 'ok',
    center: { label: 'документов', value: String(summary.total) },
    rings: [],
    stats: [
      { label: 'Файлов', value: String(summary.total) },
      { label: 'RU', value: String(summary.counts.ru) },
      { label: 'EN', value: String(summary.counts.en) },
      { label: 'ZH', value: String(summary.counts.zh) },
      { label: 'mixed', value: String(summary.counts.mixed) },
      { label: 'und', value: String(summary.counts.und) },
      { label: 'Переводов', value: String(check.checked) },
      { label: 'Устарело/пропало', value: String(bad) },
    ],
    tables: [], telemetry: [], staleFiles: check.stale.map((x) => x.key), translations: translationRows, notes,
    command: 'node scripts/content-lang.mjs --check',
  }
}

export function memorySnapshot(root, now = Date.now(), { recallPath, localIndexPath } = {}) {
  const map = knowledgeMap(root, now)
  const vector = semanticIndex(root, now)
  const recall = sessionHistory(root, now, recallPath)
  const local = localMemory(root, now, { localIndexPath })
  const checks = healthChecks(map, vector, recall, local, now)
  const passed = checks.filter((check) => check.ok).length
  const score = Math.round((passed / checks.length) * 100)
  const criticalFail = checks.some((check) => check.critical && !check.ok)
  const warnFail = checks.some((check) => !check.ok)
  const level = criticalFail ? 'bad' : warnFail ? 'warn' : 'ok'
  const history = readMemoryHistory(root)
  const content = contentLanguage(root, now)
  const types = [vector, map, recall, local, content].map((type) => {
    let trend = trendFor(type.id, history)
    if (!trend && type.id === 'vector' && Array.isArray(type.history) && type.history.length) {
      const runs = [...type.history].reverse()
      trend = {
        label: 'Hit@1 (smoke), %',
        unit: '%',
        points: runs.map((run) => run.questions ? Math.round((run.hit1 / run.questions) * 100) : 0),
        at: runs.map((run) => run.at || ''),
      }
    }
    return { ...type, trend }
  })
  return {
    ok: true,
    generatedAt: new Date(now).toISOString(),
    health: {
      level,
      score,
      center: { label: 'здоровье', value: `${score}%` },
      checks,
      attention: checks.filter((check) => !check.ok).map(({ id, label, value, target, critical, command }) => ({
        id, label, value, target, critical, command,
      })),
      rings: healthRings(vector, now),
    },
    types,
  }
}
