/**
 * @file webpush.js
 * @role Web Push without third-party packages: RFC 8291 message encryption
 *   (`aes128gcm`) and RFC 8292 VAPID authorization.
 * @exports generateVapidKeys, vapidAuthorization, encryptPayload, sendNotification,
 *   isGone, restoreVapidKeys, publicKeyOf
 * @uses node:crypto (ECDH P-256, HKDF-SHA256, AES-128-GCM, ES256)
 * @invariants
 * - No network calls outside `sendNotification`; encryption is pure given its options.
 * - Correctness is pinned by the RFC 8291 Appendix A vector in `test/webpush.test.mjs`
 *   — a change here that breaks that test is a change that breaks real browsers.
 * - No secret is ever logged or returned to a caller that only formats a message.
 */

import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto'

/** Bytes of one P-256 uncompressed public point: `0x04 || X(32) || Y(32)`. */
const POINT_BYTES = 65
/** RFC 8188 record size we advertise in every body; one record fits every notification. */
export const RECORD_SIZE = 4096
/** Delimiter of the last (and only) record in an `aes128gcm` body. */
const LAST_RECORD = 0x02
const KEY_INFO_PREFIX = Buffer.from('WebPush: info\u0000', 'latin1')
const CEK_INFO = Buffer.from('Content-Encoding: aes128gcm\u0000', 'latin1')
const NONCE_INFO = Buffer.from('Content-Encoding: nonce\u0000', 'latin1')
const ONE_DAY_SECONDS = 24 * 60 * 60

/**
 * Decode base64url (browser `PushSubscription` keys) into bytes.
 * @param {string} value
 * @returns {Buffer}
 */
export function fromBase64Url(value) {
  const normalized = String(value).replaceAll('-', '+').replaceAll('_', '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const decoded = Buffer.from(padded, 'base64')
  if (decoded.length === 0) throw new Error('пустое значение base64url')
  return decoded
}

/**
 * @param {Buffer|Uint8Array} bytes
 * @returns {string} base64url without padding
 */
export function toBase64Url(bytes) {
  return Buffer.from(bytes).toString('base64url')
}

/**
 * Generate the VAPID key pair. The private half is a PKCS#8 PEM; it is stored in
 * the DSH credential store and never leaves the host.
 * @returns {{ publicKey: string, privateKey: string }} public key as base64url point
 */
export function generateVapidKeys() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  return {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKeyOf(privateKey),
  }
}

/**
 * Extract the uncompressed public point (base64url) from a private or public key.
 * A P-256 SPKI always ends with `04 || X || Y`, so the tail is the point itself.
 * @param {import('node:crypto').KeyObject} keyObject
 * @returns {string}
 */
export function publicKeyOf(keyObject) {
  const spki = createPublicKey(keyObject).export({ type: 'spki', format: 'der' })
  return toBase64Url(spki.subarray(spki.length - POINT_BYTES))
}

/**
 * RFC 8292 `Authorization` header value for one push service endpoint.
 * @param {{ endpoint: string, privateKeyPem: string, publicKey: string,
 *   subject?: string, now?: number, lifetimeSeconds?: number }} options
 * @returns {string} `vapid t=<jwt>,k=<public key>`
 */
export function vapidAuthorization(options) {
  const { endpoint, privateKeyPem, publicKey } = options
  const subject = options.subject ?? 'mailto:stratum@stratum.is'
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000)
  const lifetime = Math.min(options.lifetimeSeconds ?? ONE_DAY_SECONDS, ONE_DAY_SECONDS)
  const header = toBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const claims = toBase64Url(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: nowSeconds + lifetime,
    sub: subject,
  }))
  const signingInput = Buffer.from(`${header}.${claims}`, 'latin1')
  const signature = sign('sha256', signingInput, {
    key: createPrivateKey(privateKeyPem),
    dsaEncoding: 'ieee-p1363',
  })
  return `vapid t=${header}.${claims}.${toBase64Url(signature)},k=${publicKey}`
}

/**
 * Encrypt one notification payload for one subscription (RFC 8291, `aes128gcm`).
 * Fixed `salt` and `privateKey` make the output deterministic — that is how the
 * in-repo test reproduces the RFC vector byte for byte.
 * @param {string|Buffer} payload
 * @param {{ keys: { p256dh: string, auth: string } }} subscription
 * @param {{ salt?: Buffer, privateKey?: string, recordSize?: number }} [options]
 * @returns {Buffer} request body: header, then one encrypted record
 */
export function encryptPayload(payload, subscription, options = {}) {
  const uaPublic = fromBase64Url(subscription.keys.p256dh)
  const authSecret = fromBase64Url(subscription.keys.auth)
  if (uaPublic.length !== POINT_BYTES) throw new Error('p256dh: ожидалась точка P-256 из 65 байт')
  if (authSecret.length !== 16) throw new Error('auth: ожидалось 16 байт')

  const ephemeral = createECDH('prime256v1')
  if (options.privateKey !== undefined) ephemeral.setPrivateKey(fromBase64Url(options.privateKey))
  else ephemeral.generateKeys()
  const asPublic = ephemeral.getPublicKey()
  const shared = ephemeral.computeSecret(uaPublic)

  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, Buffer.concat([KEY_INFO_PREFIX, uaPublic, asPublic]), 32))
  const salt = options.salt ?? randomBytes(16)
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, CEK_INFO, 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, NONCE_INFO, 12))

  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([LAST_RECORD])])
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])

  const recordSize = options.recordSize ?? RECORD_SIZE
  const header = Buffer.alloc(16 + 4 + 1 + POINT_BYTES)
  salt.copy(header, 0)
  header.writeUInt32BE(recordSize, 16)
  header.writeUInt8(POINT_BYTES, 20)
  asPublic.copy(header, 21)
  return Buffer.concat([header, ciphertext])
}

/**
 * Deliver one notification to one subscription.
 * Redirects are not followed: a push service answers 201 directly, and a
 * redirect would send the encrypted body to an address nobody registered.
 * @param {{ endpoint: string, keys: { p256dh: string, auth: string } }} subscription
 * @param {object} message JSON payload understood by `sw.js`
 * @param {{ privateKeyPem: string, publicKey: string, subject?: string,
 *   ttlSeconds?: number, now?: number, fetchImpl?: typeof fetch }} vapid
 * @returns {Promise<{ ok: boolean, status: number, gone: boolean, error?: string }>}
 */
export async function sendNotification(subscription, message, vapid) {
  const body = encryptPayload(JSON.stringify(message), subscription)
  const doFetch = vapid.fetchImpl ?? fetch
  try {
    const response = await doFetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'content-encoding': 'aes128gcm',
        ttl: String(vapid.ttlSeconds ?? ONE_DAY_SECONDS),
        urgency: message.urgency ?? 'normal',
        authorization: vapidAuthorization({ ...vapid, endpoint: subscription.endpoint }),
      },
      body,
      redirect: 'manual',
    })
    const status = response.status
    return { ok: status >= 200 && status < 300, status, gone: status === 404 || status === 410 }
  } catch (error) {
    return { ok: false, status: 0, gone: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Rebuild a private key object from a stored PEM so a corrupt record fails at
 * activation rather than on the first notification.
 * @param {string} pem
 * @returns {import('node:crypto').KeyObject}
 */
export function restoreVapidKeys(pem) {
  return createPrivateKey(pem)
}
