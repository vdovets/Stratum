#!/usr/bin/env node
// Напоминание (без ИИ) проверить первые реальные прогоны новых таймеров:
// analytics-refresh и journal-polygon. Читает inbox/reglament/runs.jsonl и логи
// inbox/reglament/logs/*.log, шлёт короткий отчёт в тему «Хост» и на почту.
//   node scripts/first-runs-remind.mjs --dry   # только печать
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TASKS = ['analytics-refresh', 'journal-polygon']
const RUNS = join('inbox', 'reglament', 'runs.jsonl')
const LOGS = join('inbox', 'reglament', 'logs')
const NOTIFY = join('docs', 'host', 'notify.json')
const TO = 'stratum@stratum.is'

function summarize() {
  const out = {}
  for (const t of TASKS) out[t] = { runs: [], lastLog: '' }
  const path = join(ROOT, RUNS)
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const s = line.trim(); if (!s) continue
      try {
        const r = JSON.parse(s)
        if (out[r.task]) out[r.task].runs.push(r)
      } catch { /* мусор */ }
    }
  }
  for (const t of TASKS) {
    const lp = join(ROOT, LOGS, t + '.log')
    if (existsSync(lp)) {
      const lines = readFileSync(lp, 'utf8').split(/\r?\n/).filter(Boolean)
      out[t].lastLog = (lines[lines.length - 1] || '').slice(0, 160)
    }
  }
  return out
}

export function buildText(data) {
  const lines = ['⏰ Напоминание (без ИИ): проверь первые реальные прогоны новых таймеров', '']
  for (const t of TASKS) {
    const d = data[t]
    if (!d.runs.length) lines.push(`• ${t}: запусков в журнале нет — таймер ещё не срабатывал (или упал до записи, смотри /var/log/reglament-${t}.log)`)
    else {
      const last = d.runs[d.runs.length - 1]
      lines.push(`• ${t}: запусков ${d.runs.length}, последний код ${last.code} (${last.ts})`)
    }
    if (d.lastLog) lines.push(`  лог: ${d.lastLog}`)
  }
  lines.push('', 'Что проверить:')
  lines.push('- analytics-refresh: портал поднял patch-версию (1.40.1+), снимок аналитики обновлён, тег portal-v… есть; иначе смотри /tmp/analytics-refresh*.log и /var/log/reglament-analytics-refresh.log')
  lines.push('- journal-polygon: статусы журнала (journal/test-status.json, test-findings.json) пришли PR и портал journal-tests.html обновился; иначе /var/log/reglament-journal-polygon.log')
  lines.push('', 'Это напоминание: действий само не делает. Напоминание одноразовое (first-runs-remind.timer).')
  return lines.join('\n')
}

async function main() {
  const dry = process.argv.includes('--dry')
  const text = buildText(summarize())
  console.log(text)
  if (dry) return 0
  let failed = 0
  try {
    const conf = JSON.parse(readFileSync(join(ROOT, NOTIFY), 'utf8'))
    const env = readFileSync('/run/secrets/tgbridge.env', 'utf8')
    const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
    if (!conf.chat || !token) throw new Error('нет chat/токена')
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: conf.chat, message_thread_id: conf.thread, text: text.slice(0, 4000), disable_web_page_preview: true }) })
    const json = await res.json()
    if (!json.ok) throw new Error(json.description)
    console.log('Telegram: отправлено (message ' + json.result.message_id + ')')
  } catch (e) { console.error('Telegram: ' + e.message); failed = 1 }
  try {
    const { sendMail } = await import('./lib/smtp.mjs')
    await sendMail({ to: TO, subject: '⏰ Напоминание: первые прогоны новых таймеров', text })
    console.log('Почта: отправлено на ' + TO)
  } catch (e) { console.error('Почта: ' + e.message); failed = 1 }
  return failed
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((c) => { process.exitCode = c }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
