/**
 * Read-only memory health snapshot for Spiral Home.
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
import { collectFiles } from '../../scripts/memory.mjs'

const STALE_INDEX_HOURS = 36
const WARN_INDEX_HOURS = 24
const STALE_MAP_HOURS = 168
const STALE_RECALL_HOURS = 24
const STALE_LOCAL_HOURS = 24
const HIT1_TARGET = 8
const HIT5_TARGET = 10
const DEFAULT_RECALL = '/tmp/recall/corpus.tsv'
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
      stats: [{ label: 'Файл', value: 'docs/knowledge-map.md не найден' }],
      notes: [],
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
    notes: problems.slice(0, 5),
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
      notes: [],
      history: runs,
    }
  }

  const files = index.files && typeof index.files === 'object' ? index.files : {}
  const fileCount = Object.keys(files).length
  const chunks = sumChunks(files)
  const bytes = statSync(indexFile).size
  const age = ageHours(index.builtAt, now)
  let drift = null
  try {
    const scan = scanFreshness({ repo: root, index })
    if (scan) {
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
    history: runs,
    expanded,
  }
}

function sessionHistory(root, now, recallPath) {
  const file = recallPath || process.env.RECALL_OUT || DEFAULT_RECALL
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
      notes: ['Выжимка живёт только в /tmp (права 600); сюда попадают только счётчики.'],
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
    notes: [
      'Выжимка лежит только в /tmp/recall/corpus.tsv (права 600); сюда попадают только счётчики, без текста разговоров.',
      status === 'warn' ? 'Выжимка старше суток — при следующем запросе recall обновится сама или: node scripts/recall.mjs --build.' : '',
    ].filter(Boolean),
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
    let missing = 0
    let stale = 0
    let extra = 0
    for (const rel of current) {
      const row = known.get(rel)
      if (!row) {
        missing += 1
        continue
      }
      try {
        const st = statSync(join(root, rel))
        if (Number(row.size) !== st.size || Number(row.mtime) !== Math.floor(st.mtimeMs)) stale += 1
      } catch {
        missing += 1
      }
    }
    const currentSet = new Set(current)
    for (const rel of known.keys()) if (!currentSet.has(rel)) extra += 1
    const drift = missing + stale + extra
    const bytes = statSync(file).size
    const age = ageHours(builtAt, now)
    const driftShare = rows.length ? Math.max(0, 1 - drift / rows.length) : 0
    const status = (age !== null && age > STALE_LOCAL_HOURS) || (rows.length > 0 && drift > rows.length * 0.25)
      ? 'bad'
      : (drift > 0 || !builtAt) ? 'warn' : 'ok'
    const notes = []
    if (drift > 0) notes.push(`Лёгкий каталог отстал на ${drift} файлов — пересборка: node scripts/memory.mjs --build.`)
    if (!builtAt || (age !== null && age > STALE_LOCAL_HOURS)) notes.push('Каталог старше суток — следующий запрос или сборка обновит его.')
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
        { label: 'Модель', value: `fts5-bm25 · v${version} · 2000 симв.` },
        { label: 'Документов', value: String(rows.length) },
        { label: 'Фрагментов', value: String(totalChunks) },
        { label: 'Размер индекса', value: `${round1(bytes / 1048576)} МБ` },
        { label: 'Собран', value: builtAt ? `${builtAt.replace('T', ' ').slice(0, 16)} UTC (${hoursText(age)} назад)` : '—' },
        { label: 'Дрейф', value: `${drift} файлов (нет ${missing}, устарело ${stale}, лишних ${extra})` },
        { label: 'Источники', value: `docs ${sources.docs || 0} · inbox ${sources.inbox || 0} · карта ${sources.map || 0} · recall ${sources.recall || 0} · root ${sources.root || 0}` },
        { label: 'Recall в каталоге', value: `${sources.recall || 0} реплик` },
      ],
      notes,
      history: [],
      counts: { files: rows.length, chunks: totalChunks, drift },
    }
  } catch (err) {
    return {
      ...base,
      status: 'bad',
      center: { label: 'фрагментов', value: '—' },
      rings: [],
      stats: [{ label: 'Ошибка чтения', value: err instanceof Error ? err.message : String(err) }],
      notes: ['Не удалось прочитать .cache/memory/memory.sqlite (возможно, идёт сборка).'],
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
    },
    {
      id: 'drift',
      label: 'Дрейф индекса',
      value: drift === null ? 'нет данных' : `${drift} файлов`,
      target: '0 файлов',
      ok: drift === 0,
      critical: false,
    },
    {
      id: 'hit1',
      label: 'Hit@1 (smoke)',
      value: latest ? `${latest.hit1}/${latest.questions}` : 'нет замера',
      target: `≥ ${HIT1_TARGET}/12`,
      ok: Boolean(latest && latest.hit1 >= HIT1_TARGET),
      critical: false,
    },
    {
      id: 'hit5',
      label: 'Hit@5 (smoke)',
      value: latest ? `${latest.hit5}/${latest.questions}` : 'нет замера',
      target: `≥ ${HIT5_TARGET}/12`,
      ok: Boolean(latest && latest.hit5 >= HIT5_TARGET),
      critical: true,
    },
    {
      id: 'map',
      label: 'Карта знаний',
      value: `${rowsLine}/${docsLine}`,
      target: 'полное покрытие',
      ok: map.status === 'ok' && problemsLine === '0',
      critical: false,
    },
    {
      id: 'recall',
      label: 'История сессий',
      value: recallReplies ? `${recallReplies} реплик` : 'нет выжимки',
      target: `выжимка ≤ ${STALE_RECALL_HOURS} ч`,
      ok: recall.status === 'ok',
      critical: false,
    },
    {
      id: 'local',
      label: 'Лёгкая память',
      value: local.status === 'missing' ? 'нет индекса' : `${local.counts.files} файлов, ${local.counts.chunks} фрагментов`,
      target: `индекс ≤ ${STALE_LOCAL_HOURS} ч, дрейф 0`,
      ok: local.status === 'ok',
      critical: false,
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
  return {
    ok: true,
    generatedAt: new Date(now).toISOString(),
    health: {
      level,
      score,
      center: { label: 'здоровье', value: `${score}%` },
      checks,
      rings: healthRings(vector, now),
    },
    types: [vector, map, recall, local],
  }
}
