#!/usr/bin/env node
// token-report — сколько токенов жгут сессии DSH и на что они уходят.
//
// Зачем: «система жжёт токены» — это ощущение, пока нет чисел. Считаем по
// журналам сессий (`$DSH_HOME/sessions/*/session-*/session.v4.jsonl.zstd`):
// запросы, вход без кэша, кэш-чтение, выход, средний промпт, топ сессий
// и размер схемы инструментов (сколько из каждого запроса — это описание
// инструментов, а не работа).
//
//   node scripts/token-report.mjs                 # 7 дней, топ-10
//   node scripts/token-report.mjs --days 14 --top 15
//   node scripts/token-report.mjs --json          # машиночитаемо
//   node scripts/token-report.mjs --schema        # только схема инструментов
//
// Только чтение: скрипт ничего не пишет и не отправляет.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const days = Number(opt('days', 7))
const top = Number(opt('top', 10))
const asJson = flag('json')
const schemaOnly = flag('schema')
const root = opt(
  'sessions-dir',
  process.env.DSH_SESSIONS_DIR ||
    path.join(process.env.DSH_HOME || path.join(homedir(), '.dsh'), 'sessions'),
)

if (!existsSync(root)) {
  console.error(`нет каталога сессий: ${root} (укажите --sessions-dir или DSH_SESSIONS_DIR)`)
  process.exit(2)
}

const since = Date.now() - days * 864e5

/** Один журнал сессии → сводка по запросам. */
function readSession(file) {
  let text
  try {
    text = zstdDecompressSync(readFileSync(file)).toString('utf8')
  } catch {
    return null
  }
  const result = {
    title: '',
    preset: '',
    cwd: '',
    start: 0,
    end: 0,
    requests: 0,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    prompts: [],
    byDay: new Map(),
    header: null,
  }
  for (const line of text.split('\n')) {
    if (!line) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    const time = Number(event.time) || 0
    if (time) {
      if (!result.start || time < result.start) result.start = time
      if (time > result.end) result.end = time
    }
    if (event.type === 'session/title' && event.data?.title) result.title = event.data.title
    if (event.type === 'session') {
      result.preset = event.agentPreset || result.preset
      result.cwd = event.cwd || result.cwd
    }
    // Берём ПОСЛЕДНЮЮ шапку запроса сессии: после смены MCP/пресетов схема меняется,
    // и отчёт --schema должен показывать актуальную, а не первую за всю жизнь сессии.
    if (event.type === 'request/header' && event.data?.header) result.header = event.data.header
    // В сумму попадают только запросы окна: иначе --days 1 показывал
    // итог всей многосуточной сессии, а дни — только её хвост.
    if (event.type === 'assistant/message' && event.data?.usage && (!time || time >= since)) {
      const u = event.data.usage
      const prompt = (u.inputTokens || 0) + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0)
      result.requests += 1
      result.input += u.inputTokens || 0
      result.cacheRead += u.cacheReadTokens || 0
      result.cacheWrite += u.cacheWriteTokens || 0
      result.output += u.outputTokens || 0
      result.prompts.push(prompt)
      // День считаем по времени запроса, а не по концу сессии:
      // многосуточная сессия иначе целиком падает на день закрытия.
      // В окно --days попадают только запросы окна; итоги по сессиям — все.
      if (!time || time >= since) {
        const day = new Date(time || result.end || Date.now()).toISOString().slice(0, 10)
        const bucket = result.byDay.get(day) || { requests: 0, cacheRead: 0, output: 0, total: 0 }
        bucket.requests += 1
        bucket.cacheRead += u.cacheReadTokens || 0
        bucket.output += u.outputTokens || 0
        bucket.total += prompt + (u.outputTokens || 0)
        result.byDay.set(day, bucket)
      }
    }
  }
  result.total = result.input + result.cacheRead + result.cacheWrite + result.output
  return result
}

/** Схема инструментов одного запроса → токены по серверам (оценка: 4 символа ≈ 1 токен). */
function schemaByServer(header) {
  const groups = new Map()
  for (const tool of header?.tools || []) {
    const m = /^mcp__(.+?)__/.exec(tool.name)
    const key = m ? `mcp:${m[1]}` : `core:${tool.name}`
    const entry = groups.get(key) || { count: 0, chars: 0 }
    entry.count += 1
    entry.chars += JSON.stringify(tool).length
    groups.set(key, entry)
  }
  return [...groups]
    .map(([name, v]) => ({ name, count: v.count, tokens: Math.round(v.chars / 4) }))
    .sort((a, b) => b.tokens - a.tokens)
}

const sessions = []
for (const workspace of readdirSync(root)) {
  const dir = path.join(root, workspace)
  let entries
  try {
    if (!statSync(dir).isDirectory()) continue
    entries = readdirSync(dir)
  } catch {
    continue
  }
  for (const entry of entries) {
    if (!entry.startsWith('session-')) continue
    const file = path.join(dir, entry, 'session.v4.jsonl.zstd')
    if (!existsSync(file)) continue
    const s = readSession(file)
    if (!s || !s.requests) continue
    if (s.end < since) continue
    s.id = entry.replace('session-', '')
    sessions.push(s)
  }
}

if (!sessions.length) {
  console.log(`сессий с запросами за ${days} дн. нет в ${root}`)
  process.exit(0)
}

const sorted = [...sessions].sort((a, b) => b.total - a.total)
const newestHeader = [...sessions]
  .filter((s) => s.header)
  .sort((a, b) => b.end - a.end)[0]?.header
const schema = newestHeader ? schemaByServer(newestHeader) : []
const schemaTotal = schema.reduce((n, s) => n + s.tokens, 0)

const sum = (key) => sessions.reduce((n, s) => n + s[key], 0)
const totals = {
  sessions: sessions.length,
  requests: sessions.reduce((n, s) => n + s.requests, 0),
  input: sum('input'),
  cacheRead: sum('cacheRead'),
  cacheWrite: sum('cacheWrite'),
  output: sum('output'),
  total: sum('total'),
}
const prompts = sessions.flatMap((s) => s.prompts)
totals.avgPrompt = Math.round(prompts.reduce((a, b) => a + b, 0) / prompts.length)
totals.maxPrompt = Math.max(...prompts)

// Доля регламента: сессии, чья тема — из списка задач расписания (schedule_list
// на 12.12). Список живёт здесь, чтобы цифру можно было воспроизвести, а не
// вспоминать, какие сессии попадали в «регламент».
if (flag('scheduled')) {
  const scheduled =
    /дайджест Plane|сводка аудита DSH|Догон behind|выпуск журнала|Полигон журнала|Пульс портала|Ежедневный аудит порядка|Кросс-тест|Виток Спирали|Свод долгов|Снимок аудита|Портал-цикл/
  const inside = sessions.filter((s) => scheduled.test(s.title))
  const outside = sessions.filter((s) => !scheduled.test(s.title))
  const insideTotal = inside.reduce((n, s) => n + s.total, 0)
  const outsideTotal = outside.reduce((n, s) => n + s.total, 0)
  const sharePct = Number(((insideTotal / (insideTotal + outsideTotal)) * 100).toFixed(1))
  if (asJson) {
    console.log(JSON.stringify({ source: 'scripts/token-report.mjs --scheduled', generatedAt: new Date().toISOString(), windowDays: days, scheduled: { sessions: inside.length, tokens: insideTotal, sharePct }, others: { sessions: outside.length, tokens: outsideTotal } }, null, 2))
  } else {
    console.log(
      `Регламент: ${inside.length} сессий, ${(insideTotal / 1e6).toFixed(1)}M (${sharePct.toFixed(1)} %); ` +
        `остальные: ${outside.length} сессий, ${(outsideTotal / 1e6).toFixed(1)}M`,
    )
  }
  process.exit(0)
}

const byDay = new Map()
for (const s of sessions) {
  for (const [day, b] of s.byDay) {
    const d = byDay.get(day) || { sessions: 0, requests: 0, cacheRead: 0, output: 0, total: 0 }
    d.sessions += 1
    d.requests += b.requests
    d.cacheRead += b.cacheRead
    d.output += b.output
    d.total += b.total
    byDay.set(day, d)
  }
}

const M = (n) => `${(n / 1e6).toFixed(1)}M`
const K = (n) => `${(n / 1e3).toFixed(1)}k`

// Медиана и порог — чтобы алерт этапа 0 не считался руками.
const dayTotals = [...byDay.values()].map((d) => d.total).sort((a, b) => a - b)
const medianDay = dayTotals.length ? dayTotals[Math.floor(dayTotals.length / 2)] : 0

if (asJson) {
  console.log(
    JSON.stringify(
      {
        windowDays: days,
        windowSince: new Date(since).toISOString(),
        medianDay,
        alertThreshold: Math.round(medianDay * 2),
        root,
        totals,
        days: [...byDay].sort().map(([day, d]) => ({ day, ...d })),
        sessions: sorted.slice(0, top).map((s) => ({
          id: s.id,
          title: s.title,
          preset: s.preset,
          requests: s.requests,
          avgPrompt: Math.round(s.prompts.reduce((a, b) => a + b, 0) / s.requests),
          total: s.total,
          output: s.output,
        })),
        schema: { total: schemaTotal, servers: schema.slice(0, 12) },
      },
      null,
      2,
    ),
  )
  process.exit(0)
}

if (schemaOnly) {
  if (!newestHeader) {
    console.error('в осмотренных журналах нет ни одного request/header — схему инструментов не из чего взять')
    process.exit(2)
  }
  console.log(`Схема инструментов: ~${K(schemaTotal)} токенов, ${newestHeader.tools.length} инструментов`)
  for (const s of schema.slice(0, 20)) console.log(`  ${s.name.padEnd(28)} ${K(s.tokens).padStart(7)}  n=${s.count}`)
  process.exit(0)
}

console.log(`Период: последние ${days} дн., каталог ${root}`)
console.log(
  `Сессий: ${totals.sessions}  запросов: ${totals.requests}  ` +
    `вход: ${M(totals.input)}  кэш-чтение: ${M(totals.cacheRead)}  ` +
    `кэш-запись: ${M(totals.cacheWrite)}  выход: ${M(totals.output)}  всего: ${M(totals.total)}`,
)
console.log(
  `Промпт на запрос: средний ${K(totals.avgPrompt)}, максимум ${K(totals.maxPrompt)}; ` +
    `схема инструментов в нём: ~${K(schemaTotal)} (${Math.round((schemaTotal / totals.avgPrompt) * 100)}% от среднего)`,
)
console.log('\nПо дням:')
for (const [day, d] of [...byDay].sort()) {
  console.log(`  ${day}  сессий ${String(d.sessions).padStart(2)}  запросов ${String(d.requests).padStart(5)}  кэш ${M(d.cacheRead).padStart(7)}  выход ${M(d.output).padStart(6)}  всего ${M(d.total)}`)
}
console.log(`\nТоп-${Math.min(top, sorted.length)} сессий:`)
for (const s of sorted.slice(0, top)) {
  const avg = Math.round(s.prompts.reduce((a, b) => a + b, 0) / s.requests)
  console.log(`  ${M(s.total).padStart(7)}  запр. ${String(s.requests).padStart(4)}  ср.промпт ${K(avg).padStart(6)}  ${s.title || '(без темы)'}`)
}
console.log('\nСхема инструментов (из самого свежего запроса):')
for (const s of schema.slice(0, 12)) console.log(`  ${s.name.padEnd(28)} ${K(s.tokens).padStart(7)}  n=${s.count}`)
