#!/usr/bin/env node
// log-watch — сторож логов регламента: норма — тишина, новое отклонение — алерт.
//
// Читает журнал запусков `inbox/reglament/runs.jsonl` и логи
// `inbox/reglament/logs/*.log` (пишет run.sh). Виденное помнит в
// `inbox/reglament/watch-state.json` — повторный тот же сигнал не шлётся.
// На каждый новый сигнал: top-3 похожих из memory-search (Ollama bge-m3) и
// микровызов клерка (OpenRouter → DeepSeek → локальный Ollama, 2–5k токенов входа) — 1–2 предложения
// «что случилось и что проверить». Секреты вычищаются sanitize().
//
//   node scripts/log-watch.mjs                  # только печать (dry)
//   node scripts/log-watch.mjs --tg --mail      # отправить (так зовёт таймер)
//   node scripts/log-watch.mjs --no-clerk       # без микровызова модели
//   node scripts/log-watch.mjs --no-local       # не звать локальный ИИ как фолбэк
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitize } from './second-opinion.mjs'
import { askOllama } from './local-ai.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const REG = join('inbox', 'reglament')
const DEFAULTS = {
  logs: join(REG, 'logs'),
  runs: join(REG, 'runs.jsonl'),
  state: join(REG, 'watch-state.json'),
  notify: join('docs', 'reglament', 'notify.json'),
  to: 'alert@stratum.is',
}
const CLERK_MODEL = process.env.CLERK_MODEL || 'deepseek/deepseek-v4.1-flash-1214'
const CLERK_MAX_CHARS = 12000
const PATTERNS = [
  /\b(?:ERROR|FATAL|FAIL(?:ED)?|Exception|Traceback)\b/i,
  /(?:ошибка|ошибки|исключение|провал)/i,
  /\bnot ok\b/i,
]

function sha1(text) {
  return createHash('sha1').update(String(text)).digest('hex')
}

function parseArgs(argv) {
  const args = argv.slice(2)
  const known = new Set(['--dry', '--tg', '--mail', '--no-clerk', '--no-local', '--json', '--days', '--to', '--logs', '--runs', '--state', '--notify'])
  const unknown = args.filter((a) => a.startsWith('--') && !known.has(a))
  if (unknown.length) return { error: 'неизвестный флаг ' + unknown.join(', ') }
  const value = (name, fallback) => {
    const i = args.indexOf(name)
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback
  }
  const days = Number(value('--days', 1))
  if (!Number.isFinite(days) || days <= 0) return { error: '--days — положительное число дней' }
  return {
    dry: args.includes('--dry'),
    tg: args.includes('--tg'),
    mail: args.includes('--mail'),
    clerk: !args.includes('--no-clerk'),
    local: !args.includes('--no-local'),
    json: args.includes('--json'),
    days,
    to: value('--to', DEFAULTS.to),
    logs: value('--logs', DEFAULTS.logs),
    runs: value('--runs', DEFAULTS.runs),
    state: value('--state', DEFAULTS.state),
    notify: value('--notify', DEFAULTS.notify),
  }
}

export function isAnomalyLine(line) {
  const s = String(line || '').trim()
  if (!s || s.startsWith('===')) return false
  return PATTERNS.some((re) => re.test(s))
}

/** Сбои запусков из runs.jsonl в окне с since; ключ — run:task:ts:code. */
export function failingRuns(text, sinceIso) {
  const out = []
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim()
    if (!s) continue
    let row
    try { row = JSON.parse(s) } catch { continue }
    if (!row || row.code === 0 || typeof row.ts !== 'string') continue
    if (sinceIso && row.ts < sinceIso) continue
    const task = String(row.task || 'unknown')
    out.push({ key: `run:${task}:${row.ts}:${row.code}`, task, ts: row.ts, line: `код запуска ${row.code} (${row.ts})` })
  }
  return out
}

/** Строки-аномалии из логов: [{task, line}], без дедупа по state. */
export function scanLogs(logsDir, readFile = readFileSync, listDir = readdirSync) {
  const items = []
  if (!existsSync(logsDir)) return items
  for (const name of listDir(logsDir).sort()) {
    if (!String(name).endsWith('.log')) continue
    if (String(name) === 'log-watch.log') continue // свой лог: иначе алерт порождает новый сигнал каждый час
    const task = String(name).replace(/\.log$/, '')
    let text = ''
    try { text = String(readFile(join(logsDir, name), 'utf8')) } catch { continue }
    for (const raw of text.split(/\r?\n/)) {
      if (!isAnomalyLine(raw)) continue
      const line = raw.trim().slice(0, 300)
      items.push({ task, line, key: `log:${task}:${sha1(line).slice(0, 16)}` })
    }
  }
  return items
}

/** Только новые ключи (которых нет в state.seen), не больше 20. */
export function freshAnomalies(items, state, nowIso, limit = 20) {
  const seen = (state && state.seen) || {}
  const out = []
  const keys = new Set()
  for (const it of items) {
    if (seen[it.key] || keys.has(it.key)) continue
    keys.add(it.key)
    out.push({ ...it, ts: it.ts || nowIso })
    if (out.length >= limit) break
  }
  return out
}

export function pruneSeen(seen, nowIso, days = 30) {
  const cutoff = new Date(new Date(nowIso).getTime() - days * 86400000).toISOString()
  const out = {}
  for (const [k, ts] of Object.entries(seen || {})) {
    if (String(ts) >= cutoff) out[k] = ts
  }
  return out
}

/** Промт клерка: sanitize, усечение до ~2–5k токенов входа. */
export function buildClerkPrompt({ anomalies, similarByTask = {}, maxChars = CLERK_MAX_CHARS }) {
  let redactions = 0
  const parts = []
  for (const [task, list] of Object.entries(similarByTask)) {
    parts.push(`Задача ${task}: похожие фрагменты —`)
    for (const r of list || []) {
      const s = sanitize(`${r.path}:${r.line} — ${r.text}`)
      redactions += s.redactions
      parts.push('- ' + s.text.slice(0, 220))
    }
  }
  const sig = sanitize(
    anomalies.map((a) => `[${a.task}] ${a.line}`).join('\n'),
  )
  redactions += sig.redactions
  const head = 'Ты — дежурный клерк Stratum. По данным журнала регламента (systemd-таймеры без ИИ) скажи 1–2 предложения по-русски: что вероятнее случилось и что проверить человеку. Опирайся только на данные, не выдумывай, не предлагай действий, меняющих прод. Секреты не упоминай.\n\nСигналы:\n'
  let text = head + sig.text + '\n\nПохожие инциденты/документы:\n' + parts.join('\n')
  const truncated = text.length > maxChars
  if (truncated) text = text.slice(0, maxChars) + '\n…(сокращено)'
  return { prompt: text, chars: text.length, tokensEstimate: Math.ceil(text.length / 3.5), redactions, truncated }
}

function readEnvKey(path, name = 'OPENROUTER_API_KEY') {
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf('=')
      if (i > 0 && line.slice(0, i).trim() === name) return line.slice(i + 1).trim()
    }
  } catch { /* нет файла */ }
  return ''
}

export function clerkChain({ hasOpenRouter = false, hasDeepSeek = false, local = true } = {}) {
  const chain = []
  if (hasOpenRouter) chain.push('openrouter')
  if (hasDeepSeek) chain.push('deepseek')
  if (local) chain.push('local')
  return chain
}

async function callClerk(promptObject, { local = true } = {}) {
  // Цепочка: OpenRouter → прямой ключ DeepSeek (наш) → локальный Ollama → без ИИ (сигналы всё равно уходят).
  const orKey = process.env.OPENROUTER_API_KEY || readEnvKey('/run/secrets/openrouter.env', 'OPENROUTER_API_KEY')
  const dsKey = process.env.DEEPSEEK_API_KEY || readEnvKey('/run/secrets/deepseek.env', 'DEEPSEEK_API_KEY')
  const chain = clerkChain({ hasOpenRouter: Boolean(orKey), hasDeepSeek: Boolean(dsKey), local })
  if (!chain.length) return { ok: false, reason: 'нет ключей OpenRouter/DeepSeek и локальный ИИ отключён', tokens: null, promptTokens: promptObject.tokensEstimate, model: null }
  const localModel = process.env.LOCAL_AI_MODEL || 'qwen2.5:1.5b-instruct'
  const attempts = chain.map((name) => {
    if (name === 'openrouter') return { name, url: 'https://openrouter.ai/api/v1/chat/completions', key: orKey, model: CLERK_MODEL }
    if (name === 'deepseek') return { name, url: 'https://api.deepseek.com/chat/completions', key: dsKey, model: process.env.CLERK_DEEPSEEK_MODEL || 'deepseek-chat' }
    return { name: 'local', local: true, model: localModel }
  })
  const reasons = []
  for (const a of attempts) {
    if (a.local) {
      try {
        const text = await askOllama(promptObject.prompt, { model: a.model, numPredict: 300, timeoutMs: 120000 })
        if (!text) { reasons.push('local: пустой ответ'); continue }
        return { ok: true, text: sanitize(text).text.slice(0, 700), tokens: null, promptTokens: promptObject.tokensEstimate, model: 'local/' + a.model, via: 'local' }
      } catch (e) {
        reasons.push('local: ' + (e && e.message ? e.message : String(e)).slice(0, 80))
        continue
      }
    }
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 25000)
      const res = await fetch(a.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.key },
        body: JSON.stringify({ model: a.model, messages: [{ role: 'user', content: promptObject.prompt }], max_tokens: 300, temperature: 0 }),
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      const json = await res.json()
      if (!res.ok) { reasons.push(a.name + ' HTTP ' + res.status + ': ' + String(json?.error?.message || '').slice(0, 80)); continue }
      const text = String(json?.choices?.[0]?.message?.content || '').trim()
      if (!text) { reasons.push(a.name + ': пустой ответ'); continue }
      return { ok: true, text: sanitize(text).text.slice(0, 700), tokens: json?.usage?.total_tokens ?? null, promptTokens: json?.usage?.prompt_tokens ?? promptObject.tokensEstimate, model: a.name + '/' + a.model, via: a.name }
    } catch (e) {
      reasons.push(a.name + ': ' + (e && e.message ? e.message : String(e)).slice(0, 80))
    }
  }
  return { ok: false, reason: reasons.join('; ').slice(0, 160), tokens: null, promptTokens: promptObject.tokensEstimate, model: null }
}

function similarFor(query) {
  try {
    const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'memory-search.mjs'), '--query', String(query).slice(0, 200), '--json', '--allow-stale'], {
      encoding: 'utf8', timeout: 25000, maxBuffer: 16 * 1024 * 1024,
    })
    if (res.status !== 0 && res.status !== 4) return []
    const json = JSON.parse(res.stdout || '{}')
    return (json.results || []).slice(0, 3).map((r) => ({ path: r.path, line: r.line, text: String(r.text || '').replace(/\s+/g, ' ').slice(0, 140) }))
  } catch {
    return []
  }
}

export function formatReport({ anomalies, similarByTask = {}, clerk = null, sinceIso }) {
  const lines = []
  lines.push(`🚨 Сторож регламента: ${anomalies.length} новых сигналов (с ${String(sinceIso).slice(0, 16).replace('T', ' ')} UTC)`)
  lines.push('')
  const byTask = {}
  for (const a of anomalies) (byTask[a.task] = byTask[a.task] || []).push(a)
  for (const [task, list] of Object.entries(byTask)) {
    lines.push(`• ${task}: ${list.length}`)
    for (const a of list.slice(0, 5)) lines.push('  ' + String(a.line).slice(0, 200))
    const sim = similarByTask[task] || []
    if (sim.length) {
      lines.push('  похожие:')
      for (const r of sim) lines.push(`   - ${r.path}:${r.line} — ${r.text}`)
    } else {
      lines.push('  похожих не нашлось (или поиск недоступен)')
    }
  }
  lines.push('')
  if (clerk) {
    if (clerk.ok) lines.push(`Клерк (${clerk.model || CLERK_MODEL}, токенов ${clerk.tokens ?? '?'}): ${clerk.text}`)
    else lines.push(`Клерк недоступен: ${clerk.reason} (сигналы всё равно переданы)`)
  } else {
    lines.push('Клерк отключён (--no-clerk).')
  }
  lines.push('')
  lines.push('Норма — тишина; повторы не шлются (state.json). Подробности: inbox/reglament/logs, scripts/log-watch.mjs')
  return lines.join('\n')
}

async function sendTelegram(text, notifyPath) {
  if (!existsSync(notifyPath)) throw new Error('нет конфига Telegram: ' + notifyPath)
  const conf = JSON.parse(readFileSync(notifyPath, 'utf8'))
  const env = readFileSync('/run/secrets/tgbridge.env', 'utf8')
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!conf.chat || !token) throw new Error('нет chat или BOT_TOKEN')
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: conf.chat, message_thread_id: conf.thread, text: text.slice(0, 4000), disable_web_page_preview: true }),
  })
  const json = await res.json()
  if (!json.ok) throw new Error('Telegram отказал: ' + json.description)
  return json.result.message_id
}

async function main() {
  const opts = parseArgs(process.argv)
  if (opts.error) {
    console.error('ошибка: ' + opts.error)
    return 2
  }
  const nowIso = new Date().toISOString()
  const statePath = join(ROOT, opts.state)
  let state = { version: 1, lastCheck: null, seen: {} }
  try { if (existsSync(statePath)) state = { ...state, ...JSON.parse(readFileSync(statePath, 'utf8')) } } catch { /* начнём заново */ }
  const sinceIso = state.lastCheck || new Date(Date.now() - opts.days * 86400000).toISOString()
  const runsPath = join(ROOT, opts.runs)
  const runsText = existsSync(runsPath) ? readFileSync(runsPath, 'utf8') : ''
  const logItems = scanLogs(join(ROOT, opts.logs))
  const candidates = [...failingRuns(runsText, sinceIso), ...logItems]
  const anomalies = freshAnomalies(candidates, state, nowIso)

  // state сохраняется всегда: lastCheck двигается, виденное — по сигналам ниже.
  const saveState = () => {
    const seen = pruneSeen({ ...(state.seen || {}), ...Object.fromEntries(anomalies.map((a) => [a.key, nowIso])) }, nowIso)
    const next = { version: 1, lastCheck: nowIso, seen }
    mkdirSync(dirname(statePath), { recursive: true })
    writeFileSync(statePath, JSON.stringify(next, null, 2) + '\n')
    state = next
  }

  if (!anomalies.length) {
    saveState()
    if (opts.json) console.log(JSON.stringify({ anomalies: 0, sinceIso, silent: true }))
    else console.log('сторож регламента: норма — тишина')
    return 0
  }

  const similarByTask = {}
  for (const [task, list] of Object.entries(anomalies.reduce((acc, a) => { (acc[a.task] = acc[a.task] || []).push(a); return acc }, {}))) {
    similarByTask[task] = similarFor(`${task} ${list[0].line}`)
  }
  const promptObject = buildClerkPrompt({ anomalies, similarByTask })
  let clerk = null
  if (opts.clerk) clerk = await callClerk(promptObject, { local: opts.local })
  const report = formatReport({ anomalies, similarByTask, clerk, sinceIso })
  const data = { anomalies: anomalies.length, sinceIso, items: anomalies, similarByTask, clerk, promptTokensEstimate: promptObject.tokensEstimate, report }
  saveState()
  if (opts.json) console.log(JSON.stringify(data, null, 2))
  else console.log(report)
  if (opts.dry || (!opts.tg && !opts.mail)) return 0
  let failed = 0
  if (opts.tg) {
    try {
      const id = await sendTelegram(report, join(ROOT, opts.notify))
      console.log(`Telegram: отправлено (message ${id})`)
    } catch (e) {
      console.error('Telegram: ' + e.message)
      failed = 1
    }
  }
  if (opts.mail) {
    try {
      const { sendMail } = await import('./lib/smtp.mjs')
      await sendMail({ to: opts.to, subject: `🚨 Сторож регламента: ${anomalies.length} новых сигналов`, text: report })
      console.log('Почта: отправлено на ' + opts.to)
    } catch (e) {
      console.error('Почта: ' + e.message)
      failed = 1
    }
  }
  return failed
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => { process.exitCode = code }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
