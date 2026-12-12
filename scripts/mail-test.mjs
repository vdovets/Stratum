#!/usr/bin/env node
/**
 * @file scripts/mail-test.mjs
 * @role Отправка одного тестового письма от наших адресов (SMTP Яндекса) —
 *       для проверки SPF/DKIM/DMARC и доставки после правок DNS.
 * @exports main, parseArgs
 *
 * Зачем: проверка «аутентификация проходит» требует живого письма с
 * конкретного алиаса. Учётные данные — /run/secrets/yandex-smtp (600),
 * значения не печатаются.
 *
 *   node scripts/mail-test.mjs --to check-auth@verifier.port25.com \
 *     --from agent@stratum.is --subject "DMARC test" --text "..."
 *
 * Отправитель по умолчанию — `from` из секрета (stratum@stratum.is).
 * Алиасы (agent@, info@, plane@) Яндекс шлёт с того же ящика, поэтому
 * From можно подставить любой из списка алиасов домена.
 */

import { sendMail, readConfig } from './lib/smtp.mjs'

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[key] = true
    else {
      out[key] = next
      i++
    }
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const to = args.to
  if (!to) {
    console.error('нужен --to <адрес>; необязательные: --from, --subject, --text')
    return 2
  }
  const config = readConfig()
  const from = args.from && args.from !== true ? args.from : config.from
  const subject = args.subject && args.subject !== true ? args.subject : `Mail test ${new Date().toISOString()}`
  const text = args.text && args.text !== true
    ? args.text
    : `Тест отправки от Stratum.\nДата: ${new Date().toISOString()}\nОтправитель (From): ${from}\n`
  await sendMail({ to, subject, text, from })
  const safeFrom = String(from).replace(/[^\x20-\x7e]/g, '')
  const safeTo = String(to).replace(/[^\x20-\x7e]/g, '')
  console.log(`отправлено: from=${safeFrom} to=${safeTo} subject=${JSON.stringify(subject)}`)
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('mail-test.mjs')) {
  main().then(code => process.exit(code)).catch(err => {
    console.error('ошибка отправки:', err.message)
    process.exit(1)
  })
}
