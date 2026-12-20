#!/usr/bin/env node
/**
 * @file scripts/dsh-login-link.mjs
 * @role Выдать ссылку на вход в веб DSH (`?token=`) из логов контейнера: напечатать
 *       длину, положить ссылку в файл 600 или отправить письмом.
 * @exports loginLink
 *
 * Зачем: launch-токен живёт в памяти процесса и печатается в логах при старте.
 * Значит ссылку можно выдать только после перезапуска, и делать это должна
 * сессия, которая перезапуск не убил (правило — AGENTS.md, «Рестарт DSH»).
 * Инцидент 10.12: обещали письмо, а перезапуск убил ход — письмо не ушло.
 *
 * Токен не печатается: только длина, файл и адрес получателя. Это секрет входа
 * на 30 дней; после ротации cookie-секрета — единственный способ войти.
 *
 * Использование:
 *   node scripts/dsh-login-link.mjs --file /tmp/dsh-login-link [--base URL]
 *   node scripts/dsh-login-link.mjs --email stratum@stratum.is
 */
import fs from 'node:fs'
import path from 'node:path'
import { sendMail } from './lib/smtp.mjs'

const LOGS = process.env.DSH_LOGS_URL || 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=4000'
const TOKEN_FILE = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
const BASE = (process.env.DSH_WEB_URL || 'https://agents.offlinenet.io').replace(/\/+$/, '')

/**
 * Последний launch-токен из логов контейнера.
 * @returns {Promise<string>} токен (значение наружу не печатается)
 */
export async function loginLink() {
  const key = fs.readFileSync(TOKEN_FILE, 'utf8').trim()
  const res = await fetch(LOGS, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(20000) })
  const text = (await res.text()).replace(/\u0000/g, '')
  const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)]
  if (!matches.length) throw new Error('в логах контейнера dsh не найден launch-токен')
  return `${BASE}/?token=${matches[matches.length - 1][1]}`
}

function parseArgs(argv) {
  const opts = { file: '', email: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--file') opts.file = argv[++i]
    else if (arg === '--email') opts.email = argv[++i]
    else throw new Error(`неизвестный аргумент: ${arg}`)
  }
  return opts
}

async function main(argv) {
  const opts = parseArgs(argv)
  if (!opts.file && !opts.email) {
    console.log('нужен --file <путь> или --email <адрес>: ссылка — это секрет, в чат её не печатаем')
    return 2
  }
  const link = await loginLink()
  if (opts.file) {
    fs.mkdirSync(path.dirname(opts.file), { recursive: true, mode: 0o700 })
    fs.writeFileSync(opts.file, `${link}\n`, { mode: 0o600 })
    console.log(JSON.stringify({ step: 'login-link', saved: opts.file, linkLength: link.length }))
  }
  if (opts.email) {
    await sendMail({
      to: opts.email,
      subject: 'DSH: ссылка на вход',
      text: `Ссылка на вход в DSH (launch-токен текущего процесса):\n\n${link}\n\n`
        + 'Переход выдаёт cookie на 30 дней. Ссылка живёт до следующего перезапуска dsh.\n'
        + 'Если после перезапуска доступа нет — попросите операторскую сессию повторить выдачу.\n',
    })
    console.log(JSON.stringify({ step: 'login-link', emailed: opts.email, linkLength: link.length }))
  }
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
