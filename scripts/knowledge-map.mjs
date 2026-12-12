#!/usr/bin/env node
/**
 * @file scripts/knowledge-map.mjs
 * @role Карта знаний: одна строка на документ — «на какой вопрос отвечает»,
 *       ключевые слова и разделы. Черновик собирается из документа, дальше
 *       карту правят руками. `--check` ловит документ без строки и строку без
 *       документа, `--query` ищет по карте, `--accept` прогоняет приёмку.
 * @exports main, parseArgs, parseDoc, buildRows, render, emptyMap, parseMap,
 *          checkMap, queryMap, acceptance, tokenize, keywords, collapse, collectDocs
 *
 * Зачем: поиск по 3 МБ документов промахивался (3 из 8 попаданий в первые три):
 * grep листает по алфавиту, а не по смыслу. Карта — это содержание: ~190 строк,
 * которые читаются целиком и дают словарь документа, а не его тело. Истина
 * остаётся в документах: карта производная, её можно пересобрать.
 *
 * Использование:
 *   node scripts/knowledge-map.mjs --write          # собрать черновик карты
 *   node scripts/knowledge-map.mjs --check          # 0 — полное покрытие, 1 — расхождение
 *   node scripts/knowledge-map.mjs --query "вопрос" # 5 лучших строк
 *   node scripts/knowledge-map.mjs --accept         # приёмка на 20 вопросах
 *   node scripts/knowledge-map.mjs --stats          # сколько доков и строк
 *
 * Код возврата: 0 — ок, 1 — расхождение/провал приёмки, 2 — аргументы.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
const MAP_PATH = 'docs/knowledge-map.md'
// Состояние и история — не темы знаний: их ведут active.md, карточки и docs/history.
const SKIP_DIRS = ['docs/sessions', 'docs/history', 'docs/audit', 'docs/spiral/incidents', 'docs/decisions/archive']

const START = '<!-- map:start -->'
const END = '<!-- map:end -->'

export function parseArgs(argv) {
  const opts = {
    write: false, check: false, accept: false, stats: false, query: null, repo: DEFAULT_REPO, help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--write') opts.write = true
    else if (a === '--check') opts.check = true
    else if (a === '--accept') opts.accept = true
    else if (a === '--stats') opts.stats = true
    else if (a === '--repo') opts.repo = resolve(argv[++i] ?? '.')
    else if (a === '--query') { opts.query = argv[i + 1] ?? null; i++ }
    else if (a === '--help' || a === '-h') opts.help = true
    else return { error: `неизвестный аргумент: ${a}` }
  }
  if (opts.query === '') return { error: '--query требует текст вопроса' }
  return opts
}

/** Один абзац в строку: снять ссылки/подчёркивания, схлопнуть пробелы. */
export function collapse(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Первые `max` символов без обрыва слова. */
function clip(text, max = 180) {
  const s = collapse(text)
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${(space > 60 ? cut.slice(0, space) : cut).trim()}…`
}

/** Строка — метаданные, а не ответ на вопрос. */
const META = /^(обновлено|дата|статус|источник|файл|автор|ветка|pr|тема|итог|проверено|связано|решение)\s*:/i
const WANTED = /^(вопрос|зачем|коротко|о чём|что это|суть|итог)/i

/** Одна секция: заголовок + её текстовые абзацы (без списков, цитат и кода). */
function parseSections(lines) {
  const sections = [{ heading: '', paragraphs: [] }]
  let inFence = false
  let buf = []
  const flush = () => {
    const text = collapse(buf.join(' '))
    buf = []
    if (text) sections[sections.length - 1].paragraphs.push(text)
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (/^```/.test(line)) { if (inFence) flush(); inFence = !inFence; continue }
    if (inFence) continue
    const h2 = /^#{2,3}\s+(.*)$/.exec(line)
    if (h2) { flush(); sections.push({ heading: collapse(h2[1]), paragraphs: [] }); continue }
    if (!line.trim()) { flush(); continue }
    // Списки, цитаты, таблицы, метаданные — не «вопрос документа».
    if (/^\s*([-*+]|\d+[.)])\s/.test(line) || /^\s*>/.test(line) || /^\s*\|/.test(line) || META.test(line.replace(/^\s*/, ''))) {
      flush()
      continue
    }
    buf.push(line)
  }
  flush()
  return sections
}

/**
 * Разбор одного документа: заголовок, «вопрос» (раздел Вопрос/Зачем/Коротко),
 * разделы и абзацы. Возвращает то, что попадает в строку карты.
 */
export function parseDoc(text) {
  const lines = String(text || '').split('\n')
  const body = []
  let title = ''
  for (const line of lines) {
    if (!title) {
      const h1 = /^#\s+(.*)$/.exec(line)
      if (h1) { title = collapse(h1[1]); continue }
    }
    body.push(line)
  }
  const sections = parseSections(body)
  const preamble = sections.find((s) => s.heading === '')
  const named = sections.find((s) => WANTED.test(s.heading))
  const meaningful = (s) => (s && s.paragraphs.find((p) => p.length > 40)) || s?.paragraphs[0]

  const theme = clip(
    meaningful(named)
    || meaningful(preamble)
    || meaningful(sections.find((s) => s.heading && !WANTED.test(s.heading)))
    || title,
    180,
  )

  return {
    title,
    sections: sections.map((s) => s.heading).filter(Boolean),
    theme,
    hasWhy: Boolean(named),
  }
}

/** Все документы, которые должны попасть в карту (без самой карты). */
export function collectDocs(root) {
  const docs = []
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, e.name)
      const rel = relative(root, abs)
      if (e.isDirectory()) {
        if (SKIP_DIRS.includes(rel)) continue
        walk(abs)
      } else if (e.name.endsWith('.md') && rel !== MAP_PATH) {
        docs.push(rel)
      }
    }
  }
  walk(join(root, 'docs'))
  return docs.sort()
}

const STOP = new Set(`как что где почему кто куда когда зачем для про или это есть мы нас нам его ее их так уже было будет чтобы если но не на по в с к о у за из от до же ли бы тоже ещё еще надо можно нужно свой своя свои всё все чем чему эти этот эта таким также либо ведь лишь идут идти какие какой какая каким которых который которые было была были через после при между наших наша наш наши своих своей`.split(/\s+/))

/** Слова документа без усечения: для ключевых слов. */
function words(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^а-яёa-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w))
}

/**
 * Ключевые слова: частые в документе и редкие в корпусе (tf·idf).
 * Так в строку карты попадает словарь документа — «restic», «kuma», «автолея» —
 * без переписывания всего тела.
 */
export function keywords(text, df, total, { max = 8 } = {}) {
  const tf = new Map()
  for (const w of words(text)) tf.set(w, (tf.get(w) ?? 0) + 1)
  // Частота в документе x редкость в корпусе. Жёсткий отсев по редкости вреден:
  // «plane» частотно в документе, но встречается во многих — и выпадало бы,
  // хотя именно оно и есть тема документа.
  return [...tf]
    .filter(([, c]) => c >= 2)
    .map(([w, c]) => [w, c * Math.log(total / (1 + (df.get(w) ?? 1)))])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
    .slice(0, max)
    .map(([w]) => w)
}

/** Строки карты из документов: два прохода — словарь корпуса, потом строки. */
export function buildRows(root, docs = collectDocs(root)) {
  const items = docs.map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }))
  const df = new Map()
  for (const item of items) {
    for (const w of new Set(words(item.text))) df.set(w, (df.get(w) ?? 0) + 1)
  }
  return items.map((item) => ({
    file: item.file,
    ...parseDoc(item.text),
    keywords: keywords(item.text, df, items.length),
  }))
}

const SECTIONS = {
  decisions: 'Решения',
  portal: 'Портал',
  recon: 'Кросс-тест',
  spiral: 'Спираль',
  prompts: 'Задания сессий',
  reports: 'Отчёты',
  github: 'GitHub',
  'dsh-upstream': 'DSH upstream',
  rules: 'Правила',
  tasks: 'Задачи',
  images: 'Изображения',
}

function sectionOf(file) {
  const rest = file.replace(/^docs\//, '')
  const top = rest.includes('/') ? rest.split('/')[0] : 'основное'
  return SECTIONS[top] || 'Основное'
}

const cell = (text) => collapse(text).replace(/\|/g, '·') || '—'

export function render(rows) {
  const groups = new Map()
  for (const row of rows) {
    const g = sectionOf(row.file)
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(row)
  }
  const order = ['Основное', 'Решения', 'Правила', 'Кросс-тест', 'Спираль', 'Портал', 'Задачи', 'Отчёты', 'Задания сессий', 'GitHub', 'DSH upstream']
  const keys = [...groups.keys()].sort((a, b) => {
    const ia = order.indexOf(a); const ib = order.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'ru')
  })
  const out = []
  for (const key of keys) {
    out.push('', `### ${key}`, '', '| Документ | На какой вопрос отвечает | Ключевые слова | Разделы |', '|---|---|---|---|')
    for (const r of groups.get(key).sort((a, b) => a.file.localeCompare(b.file, 'ru'))) {
      const name = r.file.replace(/^docs\//, '')
      const kws = (r.keywords || []).join(', ') || '—'
      const sections = r.sections.slice(0, 5).map(cell).join(' · ') || '—'
      out.push(`| \`${name}\` | ${cell(r.theme || r.title)} | ${cell(kws)} | ${sections} |`)
    }
  }
  return out.join('\n')
}

export function emptyMap(rows) {
  return `# Карта знаний

Содержание проекта: одна строка на документ — вопрос, на который он отвечает,
ключевые слова и разделы. Карта производная: истина остаётся в документах,
здесь только навигация.

- Строк: **${rows.length}**. Собирается \`node scripts/knowledge-map.mjs --write\`,
  покрытие проверяет \`--check\`, поиск — \`--query "вопрос"\`, приёмка — \`--accept\`.
- В карту не входят состояние и история: карточки сессий (\`docs/sessions/\`),
  журнал выкладки (\`docs/history/\`), аудит (\`docs/audit/\`), карточки инцидентов
  Спирали. Их ведут свои индексы.
- «Ключевые слова» — словарь документа: частые в нём и редкие в корпусе.
  «Разделы» — заголовки второго и третьего уровня.
- Правки руками разрешены: \`--write\` перезаписывает карту, \`--check\` только сверяет.

${START}${render(rows)}${END}
`
}

/** Строки из готового файла карты: только между маркерами. */
export function parseMap(text) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < 0) return []
  const rows = []
  for (const line of text.slice(start + START.length, end).split('\n')) {
    // Делим по |, а не регуляркой: в строке четыре колонки и жадно склеить их легко.
    const parts = line.split('|').map((s) => s.trim())
    if (parts.length < 6) continue
    const file = /^`([^`]+)`$/.exec(parts[1])
    if (!file) continue
    if (/^[-:\s]+$/.test(parts[2])) continue
    rows.push({ file: `docs/${file[1]}`, question: parts[2], keywords: parts[3], sections: parts[4] })
  }
  return rows
}

export function checkMap(root, text, docs = collectDocs(root)) {
  const rows = parseMap(text)
  if (!rows.length) return { ok: false, problems: ['в карте нет ни одной строки (маркеры map:start/map:end на месте?)'] }
  const known = new Set(rows.map((r) => r.file))
  const actual = new Set(docs)
  const problems = []
  for (const doc of docs) if (!known.has(doc)) problems.push(`документ без строки в карте: ${doc}`)
  for (const row of rows) if (!actual.has(row.file)) problems.push(`строка без документа: ${row.file}`)
  const seen = new Map()
  for (const r of rows) seen.set(r.file, (seen.get(r.file) ?? 0) + 1)
  for (const [f, n] of seen) if (n > 1) problems.push(`дубль строки: ${f}`)
  return { ok: problems.length === 0, problems, rows: rows.length, docs: docs.length }
}

/** Термы запроса: без стоп-слов, длина ≥ 4, грубое усечение окончаний. */
export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^а-яёa-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP.has(w))
    .map((w) => (w.length > 6 ? w.slice(0, Math.max(5, w.length - 2)) : w))
}

/**
 * Поиск по карте: слово в теме весомее, чем в ключевых, чем в разделе;
 * имя файла — отдельный вес. Возвращает до `limit` строк по убыванию счёта.
 */
export function queryMap(rows, question, limit = 3) {
  const q = tokenize(question)
  if (!q.length) return []
  const fields = rows.map((row) => ({
    theme: ` ${row.question.toLowerCase()} `,
    kws: ` ${(row.keywords || '').toLowerCase()} `,
    sections: ` ${(row.sections || '').toLowerCase()} `,
    name: ` ${row.file.replace(/[\/_.\-]+/g, ' ').toLowerCase()} `,
  }))
  // IDF по строкам карты: общее слово («план», «журнал») весит меньше редкого
  // («restic», «21258»). Без этого выигрывали строки, где просто много общих слов.
  const df = new Map()
  for (const term of q) {
    df.set(term, fields.reduce((n, f) => n + ((f.theme + f.kws + f.sections + f.name).includes(` ${term}`) ? 1 : 0), 0))
  }
  const weight = (term) => Math.log(1 + rows.length / (1 + (df.get(term) ?? 1)))
  const scored = rows.map((row, i) => {
    const f = fields[i]
    let score = 0
    const hit = []
    for (const term of q) {
      let k = 0
      if (f.theme.includes(` ${term}`)) k += 3
      if (f.kws.includes(` ${term}`)) k += 5
      if (f.sections.includes(` ${term}`)) k += 2
      if (f.name.includes(` ${term}`)) k += 1
      if (k > 0) { hit.push(term); score += k * weight(term) }
    }
    return { ...row, score, hits: hit.length }
  })
  return scored
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file, 'ru'))
    .slice(0, limit)
}

/** Приёмка: живые вопросы владельца и документ, который обязан попасть в первые три. */
export const ACCEPTANCE = [
  ['почему выбрали Plane', ['docs/opensource-task-system.md']],
  ['куда идут бэкапы restic', ['docs/offsite-backup.md']],
  ['роль второго узла 21258', ['docs/decisions/0018-second-node-role.md']],
  ['почему журнал двуязычный', ['docs/decisions/0008-journal-bilingual.md']],
  ['как устроены стражи сессии', ['docs/spiral/charter.md', 'docs/spiral/protocol.md', 'docs/spiral/README.md']],
  ['что решили про экономию токенов', ['docs/decisions/0019-token-economy.md']],
  ['как выдаётся ссылка на вход', ['docs/dsh-web.md', 'docs/control-and-safety.md', 'docs/access.md']],
  ['почему не ставим сторонние плагины', ['docs/dsh-plugins.md']],
  ['как работают теги telegram', ['docs/tags.md', 'docs/decisions/0017-tgbridge-tags.md']],
  ['правила параллельных сессий', ['docs/parallel-sessions.md']],
  ['проверка версии ветки renumber', ['docs/branch-guard.md']],
  ['реестр объектов кросс-тест', ['docs/recon/registry.md', 'docs/recon/PLAN.md']],
  ['мониторинг kuma алерты', ['docs/kuma-monitor.md']],
  ['как устроен мост telegram', ['docs/telegram-bridge.md']],
  ['яндекс 360 мейл', ['docs/yandex360.md', 'docs/alice-yandex360.md']],
  ['журнал публикация деплой', ['docs/journal.md', 'docs/journal-deploy-log.md']],
  ['портал страницы интерфейс', ['docs/portal/guide.md', 'docs/dsh-portal.md']],
  ['инциденты секреты', ['docs/incidents.md']],
  ['рестарт dsh guard оператор', ['docs/control-and-safety.md', 'docs/runbook.md']],
  ['plane миграция дайджест', ['docs/plane-telegram.md', 'docs/plane-sessions.md']],
]

export function acceptance(rows, threshold = 15) {
  const results = ACCEPTANCE.map(([question, expected]) => {
    const got = queryMap(rows, question, 3).map((r) => r.file)
    return { question, expected, got, ok: got.some((f) => expected.includes(f)) }
  })
  const passed = results.filter((r) => r.ok).length
  return { results, passed, total: results.length, threshold, ok: passed >= threshold }
}

function print(text) { process.stdout.write(`${text}\n`) }

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.error) { print(`ошибка: ${opts.error}`); return 2 }
  if (opts.help) { print('см. шапку scripts/knowledge-map.mjs: --write, --check, --query, --accept, --stats'); return 0 }

  const mapFile = join(opts.repo, MAP_PATH)
  const docs = collectDocs(opts.repo)

  if (opts.write) {
    const rows = buildRows(opts.repo, docs)
    writeFileSync(mapFile, emptyMap(rows))
    print(`карта собрана: ${rows.length} строк, ${docs.length} документов → ${MAP_PATH}`)
    return 0
  }

  if (!existsSync(mapFile)) { print(`нет карты: ${MAP_PATH} (соберите --write)`); return 1 }
  const mapText = readFileSync(mapFile, 'utf8')

  if (opts.check) {
    const res = checkMap(opts.repo, mapText, docs)
    if (!res.ok) {
      print(`карта разошлась с документами: ${res.problems.length}`)
      for (const p of res.problems.slice(0, 30)) print(`  ${p}`)
      return 1
    }
    print(`карта сходится: ${res.rows} строк на ${res.docs} документов`)
    return 0
  }

  const rows = parseMap(mapText)

  if (opts.query != null) {
    const hits = queryMap(rows, opts.query, 5)
    if (!hits.length) { print('по карте ничего не нашлось'); return 1 }
    for (const h of hits) print(`${h.file}\n  ${h.question}\n  (совпало термов: ${h.hits})`)
    return 0
  }

  if (opts.accept) {
    const res = acceptance(rows)
    for (const r of res.results) {
      const mark = r.ok ? '✓' : '✗'
      print(`${mark} ${r.question}${r.ok ? '' : `  → ${r.got.slice(0, 2).join(', ') || 'пусто'}`}`)
    }
    print(`\nприёмка: ${res.passed}/${res.total} (порог ${res.threshold})`)
    return res.ok ? 0 : 1
  }

  if (opts.stats) {
    print(`строк в карте: ${rows.length}; документов: ${docs.length}`)
    return 0
  }

  print('нечего делать: укажите --write, --check, --query, --accept или --stats')
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main()
}
