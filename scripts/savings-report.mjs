#!/usr/bin/env node
// savings-report — недельный отчёт «Сэкономлено»: что дали регламенты без модели.
//
// Считает по факту, без догадок:
//   - запуски systemd-регламентов — из `inbox/reglament/runs.jsonl` (пишет run.sh);
//   - расход сессий DSH за окно — из `scripts/token-report.mjs --json`;
//   - оценку «сколько стоили бы эти запуски сессиями DSH» — по базовому замеру
//     `docs/tasks/savings-baseline.json`.
// Отправка: Telegram (тема «Сэкономлено», docs/savings/notify.json) и почта
// (Яндекс 360, /run/secrets/yandex-smtp). Секреты не печатаются.
//
//   node scripts/savings-report.mjs                 # только текст в терминал
//   node scripts/savings-report.mjs --tg --mail     # отправить (так зовёт таймер)
//   node scripts/savings-report.mjs --json          # машиночитаемо
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS = {
  baseline: join('docs', 'tasks', 'savings-baseline.json'),
  runs: join('inbox', 'reglament', 'runs.jsonl'),
  notify: join('docs', 'savings', 'notify.json'),
  to: 'stratum@stratum.is',
}

/** Цены DeepSeek Flash (пик): $/1M токенов. Допущение для оценки, не счёт. */
export const PRICES = { input: 0.30, cache: 0.006, output: 1.20 }

function parseArgs(argv) {
  const args = argv.slice(2)
  const known = new Set(['--days', '--tg', '--mail', '--dry', '--json', '--baseline', '--runs', '--notify', '--to'])
  const unknown = args.filter((a) => a.startsWith('--') && !known.has(a))
  if (unknown.length) return { error: 'неизвестный флаг ' + unknown.join(', ') }
  const value = (name, fallback) => {
    const i = args.indexOf(name)
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback
  }
  const days = Number(value('--days', 7))
  if (!Number.isFinite(days) || days <= 0) return { error: '--days — положительное число дней' }
  return {
    days: Math.round(days),
    tg: args.includes('--tg'),
    mail: args.includes('--mail'),
    dry: args.includes('--dry'),
    json: args.includes('--json'),
    baseline: value('--baseline', DEFAULTS.baseline),
    runs: value('--runs', DEFAULTS.runs),
    notify: value('--notify', DEFAULTS.notify),
    to: value('--to', DEFAULTS.to),
  }
}

/** Запуски из журнала: только реальные (любой код), в окне since; ok — код 0. */
export function parseRuns(text, sinceIso) {
  const result = { total: 0, ok: 0, failed: 0, byTask: {} }
  for (const line of String(text).split(/\r?\n/)) {
    const s = line.trim()
    if (!s) continue
    let row
    try { row = JSON.parse(s) } catch { continue }
    if (!row || typeof row.ts !== 'string') continue
    if (sinceIso && row.ts < sinceIso) continue
    const ok = row.code === 0
    result.total += 1
    if (ok) result.ok += 1; else result.failed += 1
    const task = String(row.task || 'unknown')
    result.byTask[task] = (result.byTask[task] || 0) + 1
  }
  return result
}

/** Оценка экономии по базе: один запуск ≈ один запрос со средним промптом и выходом. */
export function estimateSavings(runs, baseline, prices = PRICES) {
  const t = baseline.totals || {}
  const requests = t.requests || 0
  const prompt = t.avgPrompt || 0
  const outputPerRequest = requests ? (t.output || 0) / requests : 0
  const promptTotal = (t.input || 0) + (t.cacheRead || 0)
  const inputShare = promptTotal ? (t.input || 0) / promptTotal : 0
  const cacheShare = 1 - inputShare
  const perRunTokens = prompt + outputPerRequest
  const perRunUsd = (
    prompt * (inputShare * prices.input + cacheShare * prices.cache) +
    outputPerRequest * prices.output
  ) / 1e6
  return {
    runs: runs.ok,
    perRunTokens: Math.round(perRunTokens),
    perRunUsd,
    tokens: Math.round(perRunTokens * runs.ok),
    usd: perRunUsd * runs.ok,
    assumptions: 'запуск ≈ 1 запрос со средним промптом и выходом базы; цены DeepSeek Flash (пик): вход $0.30/M, кэш $0.006/M, выход $1.20/M',
  }
}

export function percentDelta(now, base) {
  if (!base) return null
  return ((now - base) / base) * 100
}

const num = (n) => Math.round(Number(n) || 0).toLocaleString('ru-RU')

export function formatReport({ current, baseline, runs, estimate, days, baselineTakenAt }) {
  const lines = []
  const sinceDay = String(current.windowSince || '').slice(0, 10)
  lines.push(`💾 Сэкономлено за ${days} дн. (с ${sinceDay})`)
  lines.push('')
  lines.push(`Запусков без модели: ${num(runs.total)} (успешно ${num(runs.ok)}, сбоев ${num(runs.failed)})`)
  const byTask = Object.entries(runs.byTask).sort((a, b) => b[1] - a[1])
  if (byTask.length) {
    lines.push('  ' + byTask.map(([task, n]) => `${task} ${n}`).join(', '))
  } else {
    lines.push('  журнала запусков пока нет — подсчёт появится после первых прогонов')
  }
  lines.push('')
  if (estimate.runs > 0) {
    lines.push(`Оценка вместо сессий DSH: ~${num(estimate.tokens)} токенов, ≈ $${estimate.usd.toFixed(2)}`)
    lines.push(`  (${num(estimate.perRunTokens)} токенов на запуск по базе; ${estimate.assumptions})`)
  } else {
    lines.push('Оценка вместо сессий DSH: пока нет запусков в журнале')
  }
  lines.push('')
  const cur = current.totals || {}
  lines.push(`Сейчас: медиана дня ${num(current.medianDay)} токенов, сессий ${num(cur.sessions)}, запросов ${num(cur.requests)}`)
  if (baselineTakenAt) {
    const delta = percentDelta(current.medianDay || 0, baseline.medianDay || 0)
    const sign = delta === null ? '' : (delta > 0 ? '+' : '−') + Math.abs(delta).toFixed(1) + '%'
    lines.push(`База (${baselineTakenAt}, ${baseline.windowDays || '?'} дн.): медиана дня ${num(baseline.medianDay)} токенов, средний промпт ${num((baseline.totals || {}).avgPrompt)}; дельта медианы дня: ${sign}`)
  }
  lines.push('')
  lines.push('Честно: разница медианы дня — шумная (влияют все сессии); главное — запуски без модели и отсутствие двойных отправок. Только факты: scripts/savings-report.mjs')
  return lines.join('\n')
}

function runTokenReport(days) {
  const script = join(ROOT, 'scripts', 'token-report.mjs')
  const res = spawnSync(process.execPath, [script, '--days', String(days), '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (res.status !== 0) throw new Error('token-report: ' + (res.stderr || res.stdout || 'код ' + res.status).slice(0, 300))
  return JSON.parse(res.stdout)
}

async function sendTelegram(text, notifyPath) {
  if (!existsSync(notifyPath)) throw new Error('нет конфига Telegram: ' + notifyPath)
  const conf = JSON.parse(readFileSync(notifyPath, 'utf8'))
  const env = readFileSync('/run/secrets/tgbridge.env', 'utf8')
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!conf.chat || !token) throw new Error('нет chat в notify.json или BOT_TOKEN в /run/secrets/tgbridge.env')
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
  const baselinePath = join(ROOT, opts.baseline)
  if (!existsSync(baselinePath)) {
    console.error('нет базового замера: ' + baselinePath)
    return 2
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  const current = runTokenReport(opts.days)
  const runsPath = join(ROOT, opts.runs)
  const runs = existsSync(runsPath) ? parseRuns(readFileSync(runsPath, 'utf8'), current.windowSince) : parseRuns('', current.windowSince)
  const estimate = estimateSavings(runs, baseline)
  const report = formatReport({
    current,
    baseline,
    runs,
    estimate,
    days: opts.days,
    baselineTakenAt: baseline.takenAt || null,
  })
  const data = { days: opts.days, windowSince: current.windowSince, runs, estimate, current: { medianDay: current.medianDay, totals: current.totals }, baseline: { takenAt: baseline.takenAt, medianDay: baseline.medianDay, windowDays: baseline.windowDays, totals: baseline.totals }, report }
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
      await sendMail({ to: opts.to, subject: `Сэкономлено: ${opts.days} дн. с ${String(current.windowSince || '').slice(0, 10)}`, text: report })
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
