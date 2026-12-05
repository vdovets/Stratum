/**
 * @file store.js
 * @role Durable, revocable state of the push channel: the VAPID key pair and the
 *   list of subscriptions — both in the DSH credential store, outside git, with
 *   no file paths to configure.
 * @exports VAPID_KEY, SUBSCRIPTIONS_KEY, normalizeSubscription, ensureVapidKeys,
 *   listSubscriptions, addSubscription, removeSubscription, markDelivered,
 *   countOf
 * @uses ../webpush.js (base64url decoding, key generation)
 * @invariants
 * - Only `modifyRecord` writes: it is the serialized read-modify-write the seam
 *   provides, so two events never publish a half-updated list.
 * - The private VAPID key never leaves this module as text: callers get the
 *   public key and a PEM they only hand to `webpush.js`.
 * - A stored subscription is validated on the way in; anything else is refused,
 *   because a fake endpoint would turn into an outbound request from the host.
 */

import { fromBase64Url, generateVapidKeys } from './webpush.js'

/** `<scope>/<id>`: the credential store's address grammar, spelled out so the
 *  bundle depends on no `@deepseek-ai/*` package of its own. */
export const VAPID_KEY = 'stratum-push/vapid'
export const SUBSCRIPTIONS_KEY = 'stratum-push/subscriptions'

/** Больше устройств не держим: старое вытесняется, иначе список растёт молча. */
const MAX_SUBSCRIPTIONS = 10
const MAX_ENDPOINT = 2048

/**
 * Проверить и нормализовать подписку, пришедшую из браузера.
 * @param {unknown} raw
 * @param {{ now?: () => number, userAgent?: string }} [options]
 * @returns {{ endpoint: string, keys: { p256dh: string, auth: string },
 *   createdAt: number, ua: string } | null}
 */
export function normalizeSubscription(raw, options = {}) {
  if (raw === null || typeof raw !== 'object') return null
  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : ''
  if (endpoint === '' || endpoint.length > MAX_ENDPOINT) return null
  let url
  try {
    url = new URL(endpoint)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const keys = raw.keys ?? {}
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : ''
  const auth = typeof keys.auth === 'string' ? keys.auth : ''
  try {
    if (fromBase64Url(p256dh).length !== 65) return null
    if (fromBase64Url(auth).length !== 16) return null
  } catch {
    return null
  }
  const ua = typeof options.userAgent === 'string' ? options.userAgent.slice(0, 120) : ''
  return { endpoint, keys: { p256dh, auth }, createdAt: options.now?.() ?? Date.now(), ua }
}

/**
 * Прочитать VAPID-пару, создав её при первом запуске. Пара лежит в
 * credential-записи как grant: приватный ключ — секрет, в git и в чат не попадает.
 * @param {{ readRecord: Function, modifyRecord: Function }} credentials
 * @returns {Promise<{ privateKeyPem: string, publicKey: string, created: boolean }>}
 */
export async function ensureVapidKeys(credentials) {
  const existing = await credentials.readRecord(VAPID_KEY)
  const payload = existing?.kind === 'grant' ? existing.payload : undefined
  if (payload && typeof payload.privateKey === 'string' && typeof payload.publicKey === 'string') {
    return { privateKeyPem: payload.privateKey, publicKey: payload.publicKey, created: false }
  }
  const generated = generateVapidKeys()
  await credentials.modifyRecord(VAPID_KEY, async (current) => {
    // Другой процесс мог создать пару, пока мы генерировали свою: чужая пара
    // уже выдана подписчикам, поэтому побеждает записанная, а не новая.
    if (current?.kind === 'grant' && typeof current.payload?.privateKey === 'string') return undefined
    return { kind: 'grant', payload: { privateKey: generated.privateKey, publicKey: generated.publicKey } }
  })
  const stored = await credentials.readRecord(VAPID_KEY)
  const settled = stored?.kind === 'grant' ? stored.payload : undefined
  if (typeof settled?.privateKey !== 'string' || typeof settled?.publicKey !== 'string') {
    throw new Error('stratum-push: не удалось сохранить VAPID-пару')
  }
  return {
    privateKeyPem: settled.privateKey,
    publicKey: settled.publicKey,
    created: settled.privateKey === generated.privateKey,
  }
}

/**
 * @param {{ readRecord: Function }} credentials
 * @returns {Promise<Array<{ endpoint: string, keys: { p256dh: string, auth: string },
 *   createdAt: number, ua: string, lastSentAt?: number, failures?: number }>>}
 */
export async function listSubscriptions(credentials) {
  const record = await credentials.readRecord(SUBSCRIPTIONS_KEY)
  const list = record?.kind === 'grant' && Array.isArray(record.payload?.list) ? record.payload.list : []
  return list.filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.endpoint === 'string')
}

/**
 * Добавить подписку (или обновить ключи существующей). Старые вытесняются.
 * @param {{ readRecord: Function, modifyRecord: Function }} credentials
 * @param {ReturnType<typeof normalizeSubscription>} subscription
 * @returns {Promise<{ count: number, added: boolean }>}
 */
export async function addSubscription(credentials, subscription) {
  let added = false
  let count = 0
  await credentials.modifyRecord(SUBSCRIPTIONS_KEY, async (current) => {
    const list = current?.kind === 'grant' && Array.isArray(current.payload?.list)
      ? current.payload.list.filter((entry) => entry !== null && typeof entry === 'object')
      : []
    const index = list.findIndex((entry) => entry.endpoint === subscription.endpoint)
    if (index >= 0) list[index] = { ...list[index], ...subscription, createdAt: list[index].createdAt ?? subscription.createdAt, failures: 0 }
    else {
      list.push(subscription)
      added = true
    }
    const trimmed = list.slice(-MAX_SUBSCRIPTIONS)
    count = trimmed.length
    return { kind: 'grant', payload: { list: trimmed } }
  })
  const stored = await listSubscriptions(credentials)
  return { count: stored.length || count, added }
}

/**
 * Убрать подписку по адресу доставки.
 * @param {{ readRecord: Function, modifyRecord: Function }} credentials
 * @param {string} endpoint
 * @returns {Promise<{ count: number, removed: boolean }>}
 */
export async function removeSubscription(credentials, endpoint) {
  let removed = false
  let count = 0
  await credentials.modifyRecord(SUBSCRIPTIONS_KEY, async (current) => {
    const list = current?.kind === 'grant' && Array.isArray(current.payload?.list)
      ? current.payload.list.filter((entry) => entry !== null && typeof entry === 'object')
      : []
    const kept = list.filter((entry) => entry.endpoint !== endpoint)
    removed = kept.length !== list.length
    count = kept.length
    return { kind: 'grant', payload: { list: kept } }
  })
  const stored = await listSubscriptions(credentials)
  return { count: countOf(stored, count), removed }
}

/** Явная длина списка: `modifyRecord` мог не позвать `mutate`, если запись пуста. */
function countOf(stored, fallback) {
  return stored.length > 0 ? stored.length : fallback
}

/**
 * Отметить успешную или неуспешную доставку; после 3 отказов подряд запись
 * удаляется — иначе мёртвая подписка остаётся навсегда и тормозит каждую отправку.
 * @param {{ readRecord: Function, modifyRecord: Function }} credentials
 * @param {string} endpoint
 * @param {{ ok: boolean, gone: boolean, now?: () => number }} outcome
 * @returns {Promise<{ kept: boolean, count: number }>}
 */
export async function markDelivered(credentials, endpoint, outcome) {
  const now = outcome.now ?? Date.now
  let kept = true
  let count = 0
  await credentials.modifyRecord(SUBSCRIPTIONS_KEY, async (current) => {
    const list = current?.kind === 'grant' && Array.isArray(current.payload?.list)
      ? current.payload.list.filter((entry) => entry !== null && typeof entry === 'object')
      : []
    const next = []
    for (const entry of list) {
      if (entry.endpoint !== endpoint) {
        next.push(entry)
        continue
      }
      if (outcome.gone) {
        kept = false
        continue
      }
      const failures = outcome.ok ? 0 : (entry.failures ?? 0) + 1
      if (failures >= 3) {
        kept = false
        continue
      }
      next.push({ ...entry, failures, ...(outcome.ok ? { lastSentAt: now() } : {}) })
    }
    count = next.length
    return { kind: 'grant', payload: { list: next } }
  })
  const stored = await listSubscriptions(credentials)
  return { kept, count: stored.length }
}
