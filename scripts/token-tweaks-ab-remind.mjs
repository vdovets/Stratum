#!/usr/bin/env node
// Напоминание (без ИИ) о A/B твиков экономии: читает детерминированный отчёт
// scripts/token-tweaks-ab.mjs --json и говорит, набрано ли >=10 длинных сессий.
//   node scripts/token-tweaks-ab-remind.mjs --dry
//   node scripts/token-tweaks-ab-remind.mjs            # печать + Telegram/почта
//   --days N, --after ISO, --sessions-dir DIR, --min-long N
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const NOTIFY = join(ROOT, 'docs', 'host', 'notify.json')
const TO = 'stratum@stratum.is'
const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback }

export function buildReminder(data, { minLong = 10, afterIso = '' } = {}) {
  const a = data.after || {}
  const b = data.before || {}
  const long = Number(a.longSessions) || 0
  const sessions = Number(a.sessions) || 0
  const requests = Number(a.requests) || 0
  const enough = long >= minLong
  const lines = [
    enough
      ? `✅ A/B твиков: данных достаточно — ${long} длинных сессий после ${afterIso} (нужно ≥${minLong}).`
      : `⏰ A/B твиков: напоминание — набрано ${long} длинных сессий из ${minLong} после ${afterIso}.`,
    `после: сессий ${sessions}, запросов ${requests}, длинных ${long}; до: сессий ${Number(b.sessions) || 0}, запросов ${Number(b.requests) || 0}.`,
    enough
      ? 'Пора запустить `node scripts/token-tweaks-ab.mjs --days 14` и разобрать отчёт (средний промпт, запросы, выход).'
      : 'Напоминание без действий: продолжаем работу/ждём сессии; скрипт сам ничего не меняет.',
    'Критерий: суммарные токены вниз при том же результате; откат — галки/бэкап профиля 20261216-token-tweaks.',
  ]
  return lines.join('\n')
}

async function main() {
  const dry = flag('dry')
  const days = opt('days', '14')
  const after = opt('after', process.env.TWEAKS_AFTER || '2026-12-16T13:00:00Z')
  const sessionsDir = opt('sessions-dir', process.env.DSH_SESSIONS_DIR || '')
  const minLong = Number(opt('min-long', '10'))
  const ab = join(ROOT, 'scripts', 'token-tweaks-ab.mjs')
  const argv = [ab, '--days', String(days), '--after', after, '--json']
  if (sessionsDir) argv.push('--sessions-dir', sessionsDir)
  const r = spawnSync(process.execPath, argv, { encoding: 'utf8', timeout: 180000 })
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'token-tweaks-ab failed').trim().slice(0, 500))
  let data
  try { data = JSON.parse(r.stdout) } catch { throw new Error('token-tweaks-ab вернул не JSON') }
  const text = buildReminder(data, { minLong, afterIso: after })
  console.log(text)
  if (dry) return 0
  let failed = 0
  try {
    if (!existsSync(NOTIFY)) throw new Error('нет docs/host/notify.json')
    const conf = JSON.parse(readFileSync(NOTIFY, 'utf8'))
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
    await sendMail({ to: TO, subject: '⏰ A/B твиков: напоминание', text })
    console.log('Почта: отправлено на ' + TO)
  } catch (e) { console.error('Почта: ' + e.message); failed = 1 }
  return failed
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((c) => { process.exitCode = c }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
