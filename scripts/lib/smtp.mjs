// smtp — минимальный SMTP-клиент Яндекса (TLS 465, AUTH LOGIN).
//
// Зачем: отчёты должны уходить на почту без зависимостей и без утечки пароля
// в логи. Учётные данные — /run/secrets/yandex-smtp (600); значения не печатаются.

import tls from 'node:tls'
import { readFileSync } from 'node:fs'

export function readConfig(path = process.env.MAIL_SECRET || '/run/secrets/yandex-smtp') {
  const cfg = {}
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) cfg[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return cfg
}

const b64 = (value) => Buffer.from(String(value), 'utf8').toString('base64')

export async function sendMail({ to, subject, text, from: fromOverride, config = readConfig(), timeout = 25000 }) {
  const { host, port = 465, user, password, from: configFrom } = config
  const from = fromOverride || configFrom
  if (!host || !user || !password || !from) throw new Error('нет host/user/password/from в SMTP-секрете')
  if (!to || !subject) throw new Error('нужны to и subject')

  const body = Buffer.from(String(text), 'utf8').toString('base64')
  const message = [
    `From: Stratum <${from}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...(body.match(/.{1,76}/g) || []),
    '',
  ].join('\r\n')

  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: Number(port), servername: host })
    let buffer = ''
    let waiter = null
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('SMTP timeout'))
    }, timeout)

    function feed(chunk) {
      buffer += chunk
      let idx
      while ((idx = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)
        if (waiter && /^\d{3} /.test(line)) {
          const done = waiter
          waiter = null
          done(line)
          return
        }
      }
    }

    const reply = () => new Promise((ok) => { waiter = ok })
    const send = (line) => socket.write(line + '\r\n')
    const expect = (line, prefix) => {
      if (!line.startsWith(prefix)) throw new Error(`${prefix.trim()}: ${line}`)
    }

    socket.on('data', feed)
    socket.on('error', (error) => { clearTimeout(timer); reject(new Error('SMTP: ' + error.message)) })

    ;(async () => {
      let line = await reply(); expect(line, '220')
      send('EHLO stratum'); line = await reply(); expect(line, '250')
      send('AUTH LOGIN'); line = await reply(); expect(line, '334')
      send(b64(user)); line = await reply(); expect(line, '334')
      send(b64(password)); line = await reply(); expect(line, '235')
      send(`MAIL FROM:<${from}>`); line = await reply(); expect(line, '250')
      send(`RCPT TO:<${to}>`); line = await reply(); expect(line, '25')
      send('DATA'); line = await reply(); expect(line, '354')
      socket.write(message + '.\r\n')
      line = await reply(); expect(line, '250')
      send('QUIT')
      clearTimeout(timer)
      socket.end()
      resolve({ ok: true, to })
    })().catch((error) => { clearTimeout(timer); socket.destroy(); reject(error) })
  })
}
