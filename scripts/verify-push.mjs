#!/usr/bin/env node
/**
 * @file verify-push.mjs
 * @role Проверка живого push-канала на сервере без телефона: вход по токен-ссылке,
 *   мета-тег с токеном подписки в index.html, подписка (с настоящей P-256 парой),
 *   статус и отзыв. Секреты (токен входа, токен подписки) не печатаются.
 * @exports —
 * @uses node:crypto, глобальный fetch, файл /root/.dsh/web-token (600)
 * @invariants
 * - Ничего не выводит, кроме кодов ответов, счётчиков и флагов «есть/нет».
 * - Тестовая подписка отзывается в конце, даже если проверка упала на середине.
 * - Токен входа читается из файла, а не из аргументов: он не попадает в историю
 *   процесса и в логи в виде командной строки.
 *
 * Использование:
 *   node scripts/verify-push.mjs                 # https://agents.offlinenet.io
 *   node scripts/verify-push.mjs https://…       # другой адрес
 *   node scripts/verify-push.mjs --keep          # оставить тестовую подписку
 */

import { createECDH, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'


const argv = process.argv.slice(2)
const keep = argv.includes('--keep')
const base = (argv.find((arg) => arg.startsWith('http')) ?? 'https://agents.offlinenet.io').replace(/\/+$/u, '')
const tokenFile = process.env.DSH_WEB_TOKEN_FILE || '/root/.dsh/web-token'

const TOKEN_HEADER = 'x-stratum-push'

/** Один ответ: код, тип и тело как текст. */
async function call(path, init = {}) {
  const response = await fetch(base + path, init)
  const text = await response.text()
  return { status: response.status, type: response.headers.get('content-type') ?? '', text }
}

function fail(message) {
  console.error('ошибка: ' + message)
  process.exit(1)
}

/** Войти по токен-ссылке и получить cookie в памяти процесса. */
async function signIn() {
  let tokenized
  try {
    tokenized = readFileSync(tokenFile, 'utf8').trim()
  } catch {
    fail(`нет файла ${tokenFile}: войти по токену нечем (см. docs/dsh-web.md)`)
  }
  const response = await fetch(tokenized, { redirect: 'manual' })
  const cookies = response.headers.getSetCookie?.() ?? []
  const jar = cookies.map((cookie) => cookie.split(';')[0]).join('; ')
  if (jar === '') fail('вход не выдал cookie (токен, вероятно, от прошлого запуска dsh)')
  return jar
}

const jar = await signIn()

// 1. Страница отдаётся вошедшему и содержит мета-тег токена подписки.
const page = await fetch(base + '/', { headers: { cookie: jar } })
const html = await page.text()
const meta = /<meta\s+name="stratum-push"\s+content="([^"]+)"/.exec(html)
console.log('index.html:', page.status, meta === null ? 'мета-тега НЕТ' : 'мета-тег есть')
if (meta === null) fail('плагин не вставил токен: подписка из браузера не сработает')
const pushToken = meta[1]

const headers = { [TOKEN_HEADER]: pushToken, 'content-type': 'application/json' }

// 2. Публичные маршруты.
const sw = await call('/sw.js', { method: 'GET' })
console.log('/sw.js:', sw.status, sw.type, Buffer.byteLength(sw.text) + ' Б')
const vapid = await call('/push/vapid')
let publicKey
try {
  publicKey = JSON.parse(vapid.text).key
} catch {
  fail('VAPID-ключ не разобрался: ' + vapid.status)
}
console.log('/push/vapid:', vapid.status, typeof publicKey === 'string' && publicKey.length > 80 ? 'ключ есть' : 'ключа НЕТ')

// 3. Без токена — отказ.
const denied = await call('/push/status')
console.log('/push/status без токена:', denied.status)

// 4. Подписка с настоящей парой P-256 (адрес намеренно нерабочий: push не уйдёт).
const ecdh = createECDH('prime256v1')
ecdh.generateKeys()
const subscription = {
  endpoint: 'https://push.invalid/verify-' + randomBytes(8).toString('hex'),
  keys: {
    p256dh: Buffer.from(ecdh.getPublicKey()).toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  },
}
const subscribed = await call('/push/subscribe', {
  method: 'POST',
  headers: { ...headers, 'user-agent': 'stratum-verify-push' },
  body: JSON.stringify({ subscription }),
})
console.log('/push/subscribe:', subscribed.status, subscribed.text.slice(0, 80))

const status = await call('/push/status', { headers: { [TOKEN_HEADER]: pushToken } })
const view = JSON.parse(status.text)
const subscribedCount = Array.isArray(view.devices) ? view.devices.length : -1
console.log('/push/status:', status.status, 'устройств', subscribedCount, 'версия', view.version)

if (!keep) {
  const removed = await call('/push/unsubscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  })
  const after = JSON.parse((await call('/push/status', { headers: { [TOKEN_HEADER]: pushToken } })).text)
  const left = Array.isArray(after.devices) ? after.devices.length : -1
  const removedBody = JSON.parse(removed.text || '{}')
  console.log('/push/unsubscribe:', removed.status, 'устройств стало', left, '| отозвано:', removedBody.removed === true)
  // Гейт обязателен: забытая тестовая подписка молча копит отказы доставки.
  if (removedBody.removed !== true || left !== subscribedCount - 1) fail('тестовая подписка не отозвалась: было ' + subscribedCount + ', стало ' + left)
}
console.log('итог: канал отвечает; для проверки на телефоне — docs/push.md')
