/**
 * @file webpush.test.mjs
 * @role Гейт корректности шифрования и VAPID: вектор RFC 8291 (Appendix A)
 *   воспроизводится байт в байт, VAPID-подпись проверяется публичным ключом,
 *   ответы push-сервиса разбираются правильно (201 / 410 / сетевой сбой).
 * @exports —
 * @uses node:test, node:assert/strict, ../webpush.js
 * @invariants
 * - Вектор — единственное доказательство, что тело поймёт настоящий браузер.
 *   Если тест падает, отправлять нельзя: клиент молча не покажет уведомление.
 */

import assert from 'node:assert/strict'
import { createPublicKey, verify } from 'node:crypto'
import test from 'node:test'

import {
  encryptPayload,
  fromBase64Url,
  generateVapidKeys,
  publicKeyOf,
  sendNotification,
  toBase64Url,
  vapidAuthorization,
} from '../webpush.js'

/** RFC 8291, Appendix A — полный набор входных и ожидаемых значений. */
const RFC = {
  /** «When I grow up, I want to be a watermelon» */
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  header: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml'
    + 'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEs'
    + 'bI_0LpXMuGvnzQ',
}

test('RFC 8291 Appendix A: тело совпадает байт в байт', () => {
  const body = encryptPayload(
    RFC.plaintext,
    { keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } },
    { salt: fromBase64Url(RFC.salt), privateKey: RFC.asPrivate },
  )
  const expected = Buffer.concat([fromBase64Url(RFC.header), fromBase64Url(RFC.ciphertext)])
  assert.equal(body.length, expected.length, 'длина тела')
  assert.equal(toBase64Url(body), toBase64Url(expected))
})

test('RFC 8291: заголовок несёт соль, размер записи и эфемерный ключ', () => {
  const body = encryptPayload(
    RFC.plaintext,
    { keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } },
    { salt: fromBase64Url(RFC.salt), privateKey: RFC.asPrivate },
  )
  assert.equal(toBase64Url(body.subarray(0, 16)), RFC.salt)
  assert.equal(body.readUInt32BE(16), 4096)
  assert.equal(body.readUInt8(20), 65)
  assert.equal(toBase64Url(body.subarray(21, 86)), RFC.asPublic)
})

test('соль и ключ по умолчанию случайны: два тела различаются', () => {
  const sub = { keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } }
  assert.notEqual(toBase64Url(encryptPayload('x', sub)), toBase64Url(encryptPayload('x', sub)))
})

test('битая подписка отвергается до сети', () => {
  assert.throws(() => encryptPayload('x', { keys: { p256dh: 'AA', auth: RFC.authSecret } }), /p256dh/)
  assert.throws(() => encryptPayload('x', { keys: { p256dh: RFC.uaPublic, auth: 'AA' } }), /auth/)
})

test('VAPID: ключ пары — точка P-256, подпись проверяется публичным ключом', () => {
  const keys = generateVapidKeys()
  assert.equal(fromBase64Url(keys.publicKey).length, 65)
  assert.equal(fromBase64Url(keys.publicKey)[0], 0x04)

  const header = vapidAuthorization({
    endpoint: 'https://fcm.googleapis.com/wp/abc',
    privateKeyPem: keys.privateKey,
    publicKey: keys.publicKey,
    now: 1_700_000_000_000,
  })
  const match = /^vapid t=([^,]+),k=(.+)$/.exec(header)
  assert.ok(match, 'форма заголовка')
  assert.equal(match[2], keys.publicKey)

  const [jwtHeader, claims, signature] = match[1].split('.')
  const live = createPublicKey({ key: keys.privateKey, format: 'pem' })
  assert.equal(
    verify('sha256', Buffer.from(`${jwtHeader}.${claims}`, 'latin1'), { key: live, dsaEncoding: 'ieee-p1363' }, fromBase64Url(signature)),
    true,
  )
  assert.deepEqual(JSON.parse(fromBase64Url(jwtHeader).toString()), { typ: 'JWT', alg: 'ES256' })
  const parsed = JSON.parse(fromBase64Url(claims).toString())
  assert.equal(parsed.aud, 'https://fcm.googleapis.com')
  assert.equal(parsed.exp, 1_700_000_000 + 86_400)
  assert.match(parsed.sub, /^mailto:/)
})

test('VAPID: запрошенный срок жизни не превышает сутки', () => {
  const keys = generateVapidKeys()
  const header = vapidAuthorization({
    endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x',
    privateKeyPem: keys.privateKey,
    publicKey: keys.publicKey,
    now: 0,
    lifetimeSeconds: 30 * 24 * 60 * 60,
  })
  const claims = JSON.parse(fromBase64Url(header.split('.')[1]).toString())
  assert.equal(claims.exp, 86_400)
  assert.equal(claims.aud, 'https://updates.push.services.mozilla.com')
})

test('publicKeyOf сходится с ключом, отданным generateVapidKeys', async () => {
  const keys = generateVapidKeys()
  const { createPrivateKey } = await import('node:crypto')
  assert.equal(publicKeyOf(createPrivateKey(keys.privateKey)), keys.publicKey)
})

test('отправка: 201 — доставлено, 410 — подписка мертва, 0 — сетевой сбой', async () => {
  const keys = generateVapidKeys()
  const sub = { endpoint: 'https://fcm.googleapis.com/wp/abc', keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } }
  const vapid = { privateKeyPem: keys.privateKey, publicKey: keys.publicKey }

  const ok = await sendNotification(sub, { title: 't' }, {
    ...vapid,
    fetchImpl: async (url, init) => {
      assert.equal(url, sub.endpoint)
      assert.equal(init.headers['content-encoding'], 'aes128gcm')
      assert.equal(init.headers.ttl, '86400')
      assert.match(init.headers.authorization, /^vapid t=/)
      assert.equal(init.redirect, 'manual')
      assert.ok(init.body.length > 86)
      return new Response(null, { status: 201 })
    },
  })
  assert.deepEqual({ ok: ok.ok, status: ok.status, gone: ok.gone }, { ok: true, status: 201, gone: false })

  const gone = await sendNotification(sub, { title: 't' }, { ...vapid, fetchImpl: async () => new Response(null, { status: 410 }) })
  assert.equal(gone.gone, true)

  const missing = await sendNotification(sub, { title: 't' }, { ...vapid, fetchImpl: async () => new Response(null, { status: 404 }) })
  assert.equal(missing.gone, true)

  const refused = await sendNotification(sub, { title: 't' }, { ...vapid, fetchImpl: async () => new Response(null, { status: 403 }) })
  assert.deepEqual({ ok: refused.ok, gone: refused.gone }, { ok: false, gone: false })

  const offline = await sendNotification(sub, { title: 't' }, {
    ...vapid,
    fetchImpl: async () => { throw new Error('fetch failed') },
  })
  assert.deepEqual({ ok: offline.ok, status: offline.status, error: offline.error }, { ok: false, status: 0, error: 'fetch failed' })
})
