#!/usr/bin/env node
// github-mail — письмо по GitHub-циклу на github@stratum.is.
//
// Зачем: владелец читает Telegram, но решения и предложения должны копиться
// в почте, а «улучшения» — отделяться тегом в теме, чтобы их можно было метить
// фильтром. SMTP — Яндекс 360 (`scripts/lib/smtp.mjs`), секрет не печатается.
//
//   node scripts/github-mail.mjs --file report.md --subject "отчёт за 09.12"
//   node scripts/github-mail.mjs --file ideas.md --subject "предложения" --tag "[GH-IDEA]"
//   --to <адрес>   по умолчанию github@stratum.is
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sendMail } from './lib/smtp.mjs'
import { isEnabled, disabledMessage } from './lib/script-switch.mjs'

if (!isEnabled('script:github-mail')) {
  console.error(disabledMessage('script:github-mail'))
  process.exit(0)
}

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

export async function main() {
  const file = arg('--file')
  const subject = arg('--subject')
  const tag = arg('--tag', '[GH]')
  const to = arg('--to', 'github@stratum.is')
  if (!file) throw new Error('нужен --file с текстом письма')
  if (!subject) throw new Error('нужен --subject')
  const path = resolve(file)
  if (!existsSync(path)) throw new Error('нет файла: ' + path)
  const text = readFileSync(path, 'utf8')
  if (!text.trim()) throw new Error('файл пустой: ' + path)
  await sendMail({ to, subject: `${tag} ${subject}`, text })
  console.log(`письмо: ${to}, тема «${tag} ${subject}», ${Buffer.byteLength(text, 'utf8')} байт`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('github-mail: ' + (error && error.message ? error.message : error))
    process.exit(1)
  })
}
