#!/usr/bin/env node
/**
 * Daily / monthly digest of the control audit trail.
 *
 * Reads docs/audit/*.jsonl (written by @stratum/control):
 * - counts by event kind and by day;
 * - which tools asked for approval and how often;
 * - subagent peaks and budget notes;
 * - jobs that ran in the background;
 * - whether the host half reported for duty (`plugin-ready`).
 *
 * Two modes:
 *   печать в терминал (по умолчанию) — для человека и для CI;
 *   `--tg` — короткая сводка в тему Telegram, тем же каналом, что `scripts/recon-tg.mjs`
 *   (Bot API напрямую, токен из /run/secrets/tgbridge.env).
 *
 * Usage:
 *   node scripts/control-audit-report.mjs                    # все месяцы, последние 14 дней
 *   node scripts/control-audit-report.mjs --days 1           # суточная сводка
 *   node scripts/control-audit-report.mjs --dir docs/audit
 *   node scripts/control-audit-report.mjs --days 1 --tg      # отправить в Telegram
 *   node scripts/control-audit-report.mjs --days 1 --tg --dry  # показать текст, не отправлять
 *
 * Куда отправлять: docs/audit/notify.json  {"chat": "-100…", "thread": 512}
 * Значения можно перебить флагами `--chat` и `--thread`.
 */
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}
const flag = (name) => args.includes(name)

const dir = path.resolve(argOf('--dir', 'docs/audit'))
const toTelegram = flag('--tg')
const dry = flag('--dry')
const days = Number(argOf('--days', toTelegram ? '1' : '14'))
const since = Date.now() - days * 24 * 60 * 60 * 1000

if (!fs.existsSync(dir)) {
  console.error(`нет каталога ${dir}`)
  process.exit(1)
}

/** @type {Array<Record<string, unknown>>} */
const allEvents = []
for (const name of fs.readdirSync(dir)) {
  if (!name.endsWith('.jsonl')) continue
  const text = fs.readFileSync(path.join(dir, name), 'utf8')
  for (const line of text.split('\n')) {
    if (line.trim().length === 0) continue
    try {
      const event = JSON.parse(line)
      if (typeof event.ts === 'string') allEvents.push(event)
    } catch {
      // skip malformed lines
    }
  }
}

// Окно отчёта. `plugin-ready` пишется только при монтировании плагина, поэтому
// журнал читаем целиком: иначе суточная сводка ложно решает, что host-часть
// не отметилась, хотя аудит пишется (долг 2026-12-08).
const events = allEvents.filter((event) => Date.parse(event.ts) >= since)

const countBy = (key) => {
  const map = new Map()
  for (const event of events) {
    const value = String(event[key] ?? '—')
    map.set(value, (map.get(value) ?? 0) + 1)
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1])
}
const kindCount = (kind) => events.filter((event) => event.kind === kind).length
const DENIED = ['irreversible-denied', 'call-budget-denied', 'subagent-budget-denied']
const denials = events.filter((event) => DENIED.includes(String(event.kind)))

/** Короткая сводка для Telegram: одна экранная страница, без таблиц. */
function digest() {
  const lines = []
  const lastDay = events.length > 0 ? String(events[events.length - 1].ts).slice(0, 10) : new Date().toISOString().slice(0, 10)
  lines.push(`Аудит DSH · ${lastDay} · за ${days} дн.`)
  lines.push('')

  if (events.length === 0) {
    lines.push('Событий нет.')
    lines.push('Если сессия шла — это подозрительно: проверьте, что host-часть плагина жива.')
    return lines.join('\n')
  }

  const dayOf = (ts) => String(ts).slice(0, 10)
  const latestOf = (list) => list.reduce((top, event) => {
    const time = Date.parse(event.ts)
    return Number.isFinite(time) && (top === null || time > top.time) ? { time, event } : top
  }, null)
  const lastEvent = latestOf(allEvents)
  const ready = latestOf(allEvents.filter((event) => event.kind === 'plugin-ready'))?.event
  lines.push(
    `Всего: ${events.length} · подтверждений ${kindCount('approval-asked')} · отказов ${denials.length}` +
      ` · субагентов ${kindCount('subagent-start')} · фоновых ${kindCount('job/registered')}`,
  )

  const peaks = new Map()
  for (const event of events.filter((item) => item.kind === 'subagent-start')) {
    const session = String(event.session ?? '—')
    peaks.set(session, Math.max(peaks.get(session) ?? 0, Number(event.live ?? 0)))
  }
  if (peaks.size > 0) {
    const [top] = [...peaks.entries()].sort((a, b) => b[1] - a[1])
    lines.push(`Пик живых субагентов: ${top[1]} (${top[0]})`)
  }

  const asked = events.filter((event) => event.kind === 'approval-asked')
  if (asked.length > 0) {
    const byTool = new Map()
    for (const event of asked) byTool.set(String(event.tool ?? '—'), (byTool.get(String(event.tool ?? '—')) ?? 0) + 1)
    lines.push(`Спрашивали: ${[...byTool.entries()].map(([tool, n]) => `${tool}×${n}`).join(', ')}`)
  }

  if (denials.length > 0) {
    lines.push('')
    lines.push('Отказы:')
    for (const event of denials.slice(-5)) {
      const what = event.command ?? event.used ?? `live=${event.live ?? '—'}`
      lines.push(`- ${event.kind}: ${String(what).slice(0, 80)}`)
    }
  }

  const budget = kindCount('subagent-budget-granted') + kindCount('call-budget-granted')
  if (budget > 0) lines.push(`Разрешений по бюджету: ${budget}`)

  const reverts = kindCount('idle-revert')
  if (reverts > 0) lines.push(`Автовозврат из полного доступа: ${reverts}`)

  lines.push('')
  // Признак живой host-части — последняя запись аудита, а не свежесть
  // `plugin-ready` (она пишется только при монтировании плагина).
  if (ready === undefined) {
    lines.push(
      `Host-часть пишет аудит: последняя запись ${dayOf(lastEvent.event.ts)}` +
        ' · `plugin-ready` нет — версия неизвестна.',
    )
  } else {
    lines.push(
      `Host-часть пишет аудит: последняя запись ${dayOf(lastEvent.event.ts)}` +
        ` · plugin-ready v${ready.version ?? '?'}, каталог ${ready.dir ?? '—'} от ${dayOf(ready.ts)}`,
    )
  }
  lines.push(`Файлы: ${[...new Set(events.map((event) => String(event.ts).slice(0, 7)))].map((m) => `${m}.jsonl`).join(', ')}`)
  return lines.join('\n')
}

/** Печать подробного отчёта для человека. */
function verboseReport() {
  console.log(`Аудит: ${events.length} событий за ${days} дн. (${dir})\n`)
  if (events.length === 0) {
    console.log('событий нет')
    return
  }

  console.log('По типам:')
  for (const [kind, count] of countBy('kind')) console.log(`  ${kind.padEnd(24)} ${count}`)

  console.log('\nПо дням:')
  const byDay = new Map()
  for (const event of events) {
    const day = String(event.ts).slice(0, 10)
    byDay.set(day, (byDay.get(day) ?? 0) + 1)
  }
  for (const [day, count] of [...byDay.entries()].sort()) console.log(`  ${day}  ${count}`)

  const asked = events.filter((event) => event.kind === 'approval-asked')
  if (asked.length > 0) {
    console.log('\nЧто спрашивало подтверждение:')
    const tools = new Map()
    for (const event of asked) tools.set(String(event.tool ?? '—'), (tools.get(String(event.tool ?? '—')) ?? 0) + 1)
    for (const [tool, count] of [...tools.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${tool.padEnd(24)} ${count}`)
  }

  const starts = events.filter((event) => event.kind === 'subagent-start')
  if (starts.length > 0) {
    const peaks = new Map()
    for (const event of starts) {
      const live = Number(event.live ?? 0)
      const session = String(event.session ?? '—')
      peaks.set(session, Math.max(peaks.get(session) ?? 0, live))
    }
    console.log('\nПик живых субагентов по сессиям:')
    for (const [session, peak] of [...peaks.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${session}  ${peak}`)
  }

  const budget = events.filter((event) => event.kind === 'budget-note')
  if (budget.length > 0) {
    console.log(`\nПревышений бюджета: ${budget.length}`)
    for (const event of budget.slice(-5)) console.log(`  ${event.ts}  ${event.session}  live=${event.live} max=${event.maxLive}`)
  }

  const jobs = events.filter((event) => event.kind === 'job/registered')
  if (jobs.length > 0) {
    console.log('\nФоновые задания:')
    for (const event of jobs.slice(-10)) console.log(`  ${event.ts}  ${event.jobKind ?? '—'}  ${String(event.label ?? '').slice(0, 60)}`)
  }
}

/** Конфиг отправки: чат и тема. Флаги перебивают файл. */
function notifyConfig() {
  let conf = {}
  const file = path.resolve(argOf('--config', path.join(dir, 'notify.json')))
  if (fs.existsSync(file)) conf = JSON.parse(fs.readFileSync(file, 'utf8'))
  return {
    chat: argOf('--chat', conf.chat),
    thread: Number(argOf('--thread', conf.thread)) || undefined,
    file,
  }
}

/** Отправить текст в тему через Bot API. */
async function sendTelegram(text) {
  const { chat, thread, file } = notifyConfig()
  if (!chat) {
    console.error(`нет чата: ожидается ${file} с полем "chat" (или --chat)`)
    process.exit(2)
  }
  const env = fs.readFileSync('/run/secrets/tgbridge.env', 'utf8')
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!token) {
    console.error('нет BOT_TOKEN в /run/secrets/tgbridge.env')
    process.exit(2)
  }
  if (dry) {
    console.log(`[dry] чат ${chat}, тема ${thread ?? '—'}:\n\n${text}`)
    return
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, message_thread_id: thread, text: text.slice(0, 4000), disable_web_page_preview: true }),
  })
  const json = await res.json()
  if (!json.ok) {
    console.error(`Telegram отказал: ${json.description}`)
    process.exit(1)
  }
  console.log(`отправлено в чат ${chat}${thread ? `, тема ${thread}` : ''} · message ${json.result.message_id}`)
}

if (toTelegram) {
  await sendTelegram(digest())
} else {
  verboseReport()
  console.log(`\n— сводка для Telegram (--tg) —\n\n${digest()}`)
}
