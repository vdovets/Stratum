#!/usr/bin/env node
/**
 * @file scripts/memory-quality.mjs
 * @role Замер качества поиска по памяти: попадание в топ-1 и топ-5, MRR, объём
 *       ответа в токенах. Пишет прогон в journal/memory-runs.json и обновляет
 *       таблицу в docs/portal/memory.md, чтобы «стало лучше или хуже» было
 *       видно цифрой, а не на ощущение.
 * @exports QUESTIONS, cosRank, summarize, runOnce, memoryStateFromRuns, updateSpiralState
 *
 * Зачем именно так: retrieval-качество в RAG измеряют набором «вопрос → ожидаемый
 * документ» и метриками Hit@1, Hit@5, MRR — это стандарт (RAGAS/ARES-подход,
 * обзоры RAG), а не наша выдумка. Токены ответа — вторая половина смысла:
 * память должна не только попадать, но и стоить дешевле чтения всего корпуса.
 *
 * Использование:
 *   node scripts/memory-quality.mjs                  # печать метрик, ничего не писать
 *   node scripts/memory-quality.mjs --write          # дописать прогон в историю
 *   node scripts/memory-quality.mjs --write --update-doc   # + таблица в портале
 *   node scripts/memory-quality.mjs --write --update-doc --update-state  # + динамика в state.json
 *
 * Без сети не работает: эмбеддинг вопроса считает Ollama (172.20.0.1:11434).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
/** Индекс жить в главном дереве: рабочее дерево .cache не имеет, а индекс общий. */
function mainRepo() {
  try {
    const common = execFileSync('git', ['-C', REPO, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return resolve(common, '..')
  } catch {
    return REPO
  }
}
const INDEX_REPO = mainRepo()

const RUNS = join(REPO, 'journal', 'memory-runs.json')
const PAGE = join(REPO, 'docs', 'portal', 'memory.md')
const STATE = join(REPO, 'docs', 'spiral', 'state.json')
const CHARS_PER_TOKEN = 2.5

/**
 * Набор вопросов: «как спросил бы владелец» → фрагмент ожидаемого пути.
 * Вопросы держим стабильными: меняя набор, меняешь шкалу, и прогоны
 * перестают сравниваться между собой.
 */
export const QUESTIONS = [
  { q: 'куда уходят бэкапы и как проверить их целостность', expect: 'docs/offsite-backup.md' },
  { q: 'что писать в карточке сессии', expect: 'docs/spiral/protocol.md' },
  { q: 'как работает поиск по смыслу по документам', expect: 'docs/memory-search.md' },
  { q: 'почему ollama ограничена по ядрам и свопу', expect: 'docs/history/2026-12-13-ollama-limits.md' },
  { q: 'правила веток и версий перед PR', expect: 'docs/branch-guard.md' },
  { q: 'как синхронизируются параллельные сессии', expect: 'docs/parallel-sessions.md' },
  { q: 'что такое стражи сессии и что они проверяют', expect: 'docs/spiral/protocol.md' },
  { q: 'как выдаются и ротируются токены моста', expect: 'docs/stratum-mcp-tokens.md' },
  { q: 'как восстановить сервис после падения', expect: 'docs/recovery.md' },
  { q: 'как устроены кросс-тесты контура', expect: 'docs/recon/PLAN.md' },
  { q: 'какие плагины стоят и почему им доверяем', expect: 'docs/dsh-plugins.md' },
  { q: 'как деплоить телеграм-бота', expect: 'docs/telegram-bridge.md' },
]

/** Позиция ожидаемого документа в выдаче (1-based) или 0, если его нет в топ-5. */
export function cosRank(results, expect) {
  const i = results.findIndex((r) => String(r.path || '').includes(expect))
  return i < 0 ? 0 : i + 1
}

/** Свод метрик по прогону. */
export function summarize(rows) {
  const n = rows.length || 1
  const hit1 = rows.filter((r) => r.rank === 1).length
  const hit5 = rows.filter((r) => r.rank > 0).length
  const mrr = rows.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / n
  const tokens = Math.round(rows.reduce((s, r) => s + r.tokens, 0) / n)
  return {
    questions: rows.length,
    hit1,
    hit5,
    mrr: Number(mrr.toFixed(3)),
    tokens_per_query: tokens,
  }
}

/** Поля прогона, которые попадают в state.json (без строк по вопросам). */
export function pickRun(run) {
  return {
    at: run.at,
    questions: run.questions,
    hit1: run.hit1,
    hit5: run.hit5,
    mrr: run.mrr,
    tokens_per_query: run.tokens_per_query,
  }
}

/** Раздел memory для docs/spiral/state.json: базовая линия, последний прогон и динамика. */
export function memoryStateFromRuns(runs, { now = new Date().toISOString() } = {}) {
  if (!Array.isArray(runs) || runs.length === 0) return null
  const baseline = pickRun(runs[0])
  const latest = pickRun(runs[runs.length - 1])
  return {
    updatedAt: now,
    questions: baseline.questions,
    baseline,
    latest,
    delta: {
      hit1: latest.hit1 - baseline.hit1,
      hit5: latest.hit5 - baseline.hit5,
      mrr: Number((latest.mrr - baseline.mrr).toFixed(3)),
      tokens_per_query: latest.tokens_per_query - baseline.tokens_per_query,
    },
    runs: runs.slice(-50).map(pickRun),
  }
}

/** Обновить только раздел memory в state.json, сохранив остальные поля. */
export function updateSpiralState(runs, { stateFile = STATE, now = new Date().toISOString() } = {}) {
  const memory = memoryStateFromRuns(runs, { now })
  if (!memory) return false
  let state = {}
  try {
    state = JSON.parse(readFileSync(stateFile, 'utf8'))
  } catch {
    state = {}
  }
  state.memory = memory
  mkdirSync(dirname(stateFile), { recursive: true })
  writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n')
  return true
}

function query(text) {
  const out = execFileSync(
    process.execPath,
    [join(REPO, 'scripts', 'memory-search.mjs'), '--query', text, '--json', '--repo', INDEX_REPO, '--allow-stale'],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 120000 },
  )
  return JSON.parse(out).results || []
}

/** Один прогон: вопросы по очереди, метрики и время. */
export function runOnce({ questions = QUESTIONS, ask = query } = {}) {
  const rows = []
  const t0 = Date.now()
  for (const item of questions) {
    const results = ask(item.q)
    const chars = results.reduce((s, r) => s + String(r.text || '').length, 0)
    rows.push({
      q: item.q,
      expect: item.expect,
      rank: cosRank(results, item.expect),
      tokens: Math.round(chars / CHARS_PER_TOKEN),
      top: results.slice(0, 3).map((r) => r.path),
    })
  }
  return { at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 100) / 10, ...summarize(rows), rows }
}

function readRuns() {
  try {
    return JSON.parse(readFileSync(RUNS, 'utf8'))
  } catch {
    return { runs: [] }
  }
}

function writeRuns(data) {
  mkdirSync(dirname(RUNS), { recursive: true })
  writeFileSync(RUNS, JSON.stringify(data, null, 2) + '\n')
}

/** Таблица последних прогонов в страницу портала: между маркерами. */
function updateDoc(runs) {
  if (!existsSync(PAGE)) return false
  const text = readFileSync(PAGE, 'utf8')
  const START = '<!-- runs:start -->'
  const END = '<!-- runs:end -->'
  const a = text.indexOf(START)
  const b = text.indexOf(END)
  if (a < 0 || b < a) return false
  const last = runs.slice(-12)
  const lines = [
    START,
    '| когда (UTC) | вопросов | Hit@1 | Hit@5 | MRR | токенов в ответе | время |',
    '|---|---|---|---|---|---|---|',
    ...last.map(
      (r) =>
        `| ${r.at.replace('T', ' ').slice(0, 16)} | ${r.questions} | ${r.hit1} | ${r.hit5} | ${r.mrr} | ~${r.tokens_per_query} | ${r.seconds} с |`,
    ),
    END,
  ]
  writeFileSync(PAGE, text.slice(0, a) + lines.join('\n') + text.slice(b + END.length))
  return true
}

function main(argv) {
  const write = argv.includes('--write')
  const doc = argv.includes('--update-doc')
  const state = argv.includes('--update-state')
  const run = runOnce()
  console.log(`вопросов: ${run.questions}`)
  console.log(`Hit@1: ${run.hit1}   Hit@5: ${run.hit5}   MRR: ${run.mrr}   токенов: ~${run.tokens_per_query}`)
  console.log(`время: ${run.seconds} с`)
  const miss = run.rows.filter((r) => r.rank === 0 || r.rank > 3)
  if (miss.length) {
    console.log('промахи и места за топ-3:')
    for (const m of miss) console.log(`  rank=${m.rank} · ${m.q} → ждали ${m.expect} · топ: ${m.top.join(', ')}`)
  }
  let data = null
  if (write) {
    data = readRuns()
    data.runs = (data.runs || []).concat(run).slice(-200)
    writeRuns(data)
    console.log(`прогон записан: ${RUNS}`)
    if (doc) console.log(updateDoc(data.runs) ? `таблица обновлена: ${PAGE}` : 'маркеры в странице не найдены')
  }
  if (state) {
    const runs = (data || readRuns()).runs || []
    console.log(updateSpiralState(runs) ? `состояние памяти обновлено: ${STATE}` : 'состояние памяти: прогонов нет')
  }
  // Порог: Hit@5 не ниже 10 из 12, иначе это деградация памяти, а не «шум».
  if (run.hit5 < Math.ceil(run.questions * 0.8)) {
    console.error(`порог качества не пройден: Hit@5 ${run.hit5} из ${run.questions}`)
    process.exitCode = 1
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2))
