#!/usr/bin/env node
// agents-diet — недельный страж размера AGENTS.md (без модели).
//
// Считает байты/строки/токены/разделы, показывает крупнейшие разделы и тех, кто
// раздут без ссылки; при превышении лимитов возвращает код 1 (таймер пишет долг).
// Отчёт: полный — почтой SMTP, короткая строка — в Telegram (тема «Сэкономлено»).
//
//   node scripts/agents-diet.mjs            # печать (dry)
//   node scripts/agents-diet.mjs --mail --tg
//   node scripts/agents-diet.mjs --json

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAX_BYTES = 16384
const MAX_LINES = 160
const MAX_SECTION_BYTES = 2048
const BYTES_PER_TOKEN = 3.8

export function analyzeAgents(text) {
  const bytes = Buffer.byteLength(text, 'utf8')
  const lines = text.split('\n').length
  const parts = text.split(/(?:^|\n)## /).slice(1)
  const sections = parts.map((p) => ({ name: p.split('\n')[0], size: Buffer.byteLength('## ' + p, 'utf8'), body: p }))
    .sort((a, b) => b.size - a.size)
  const tooBig = sections.filter((s) => s.size > MAX_SECTION_BYTES)
  const noLink = sections.filter((s) => s.size > 500 && !s.body.includes(']('))
  const bytesOver = Math.max(0, bytes - MAX_BYTES)
  return {
    bytes,
    tokens: Math.round(bytes / BYTES_PER_TOKEN),
    lines,
    maxLines: MAX_LINES,
    sections: sections.length,
    top: sections.slice(0, 5),
    tooBig,
    noLink,
    ok: bytes <= MAX_BYTES && lines <= MAX_LINES && tooBig.length === 0,
    bytesOver,
  }
}

export function historySizes({ root = ROOT, limit = 5 } = {}) {
  const out = []
  try {
    const hashes = execFileSync('git', ['log', `-${limit}`, '--format=%h', '--', 'AGENTS.md'], { cwd: root, encoding: 'utf8' })
      .split('\n').filter(Boolean)
    for (const hash of hashes) {
      const text = execFileSync('git', ['show', `${hash}:AGENTS.md`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      out.push({ hash, bytes: Buffer.byteLength(text, 'utf8') })
    }
  } catch { /* не git — пустая история */ }
  return out
}

export function buildReport(a, history = []) {
  const lines = []
  lines.push(`🧮 Диета AGENTS.md: ${a.bytes} байт ≈ ${a.tokens} токенов, ${a.lines}/${a.maxLines} строк, ${a.sections} разделов`)
  lines.push(`Лимит: ${MAX_BYTES} байт, 160 строк, секция ≤ ${MAX_SECTION_BYTES} байт; вердикт: ${a.ok ? 'в норме' : 'РАЗДУТ'}`)
  lines.push('')
  lines.push('Крупнейшие разделы:')
  for (const s of a.top) lines.push(`  ${String(s.size).padStart(5)} байт — ${s.name}`)
  if (a.tooBig.length) {
    lines.push('', 'Сверх лимита секции (перенести детали в docs/agents-details.md):')
    for (const s of a.tooBig) lines.push(`  ${s.size} байт — ${s.name}`)
  }
  if (a.noLink.length) {
    lines.push('', 'Больше 500 байт без ссылки (кандидат на одну строку + ссылку):')
    for (const s of a.noLink) lines.push(`  ${s.size} байт — ${s.name}`)
  }
  if (history.length) {
    lines.push('', 'История размера: ' + history.map((h) => `${h.hash.slice(0, 7)} ${h.bytes}`).join(' → '))
  }
  lines.push('', 'Отчёт без ИИ: scripts/agents-diet.mjs; подробности — docs/no-ai-first.md')
  return lines.join('\n')
}

function shortText(a) {
  return `🧮 AGENTS.md: ${a.bytes} байт ≈ ${a.tokens} токенов, ${a.lines}/${a.maxLines} строк, ${a.sections} разд. — ${a.ok ? 'в норме' : `РАЗДУТ (+${a.bytesOver} байт, секций сверх лимита ${a.tooBig.length})`}`
}

async function sendTelegram(text) {
  const conf = JSON.parse(readFileSync(join(ROOT, 'docs', 'savings', 'notify.json'), 'utf8'))
  const env = readFileSync('/run/secrets/tgbridge.env', 'utf8')
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!conf.chat || !token) throw new Error('нет chat/токена Telegram')
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: conf.chat, message_thread_id: conf.thread, text: text.slice(0, 4000), disable_web_page_preview: true }),
  })
  const json = await res.json()
  if (!json.ok) throw new Error('Telegram отказал: ' + json.description)
  return json.result.message_id
}

function parseArgs(argv) {
  const out = { mail: false, tg: false, dry: false, json: false, to: 'stratum@stratum.is' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--mail') out.mail = true
    else if (a === '--tg') out.tg = true
    else if (a === '--dry') out.dry = true
    else if (a === '--json') out.json = true
    else if (a === '--to') { out.to = argv[i + 1] || out.to; i += 1 }
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/agents-diet.mjs [--mail] [--tg] [--dry] [--json] [--to <адрес>]')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  const path = join(ROOT, 'AGENTS.md')
  if (!existsSync(path)) { console.error('нет AGENTS.md'); return 2 }
  const a = analyzeAgents(readFileSync(path, 'utf8'))
  const history = historySizes()
  const report = buildReport(a, history)
  if (opts.json) console.log(JSON.stringify({ ...a, history, ok: a.ok }, null, 2))
  else console.log(report)
  if (opts.dry) return a.ok ? 0 : 1
  let failed = 0
  if (opts.mail) {
    try {
      const { sendMail } = await import('./lib/smtp.mjs')
      await sendMail({ to: opts.to, subject: `🧮 Диета AGENTS.md: ${a.bytes} байт (${a.ok ? 'в норме' : 'раздут'})`, text: report })
      console.log('Почта: отправлено на ' + opts.to)
    } catch (e) { console.error('Почта: ' + e.message); failed = 1 }
  }
  if (opts.tg) {
    try {
      const id = await sendTelegram(shortText(a))
      console.log('Telegram: отправлено (message ' + id + ')')
    } catch (e) { console.error('Telegram: ' + e.message); failed = 1 }
  }
  return failed || (a.ok ? 0 : 1)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((c) => { process.exitCode = c }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
