#!/usr/bin/env node
// agents-diet — CLI-обёртка над ядром плагина @stratum/agent-diet.
// Недельный страж размера AGENTS.md (без модели): отчёт почтой SMTP и в Telegram.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyzeAgents, historySizes, buildReport, shortText } from '../infra/dsh-agent-diet/core.mjs'

export { analyzeAgents, historySizes, buildReport }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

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
  const history = historySizes({ root: ROOT })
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
