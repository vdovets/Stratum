/**
 * Pure helpers of the public session link plugin: validation, argument
 * building and public URL assembly. No I/O, no secrets — safe for tests.
 */

export const ROUTES = '/api/stratum-public-link'
export const DEFAULT_BASE = 'https://liveshare.offlinenet.io/__liveshare/public/'
export const DEFAULT_TTL_HOURS = 168
export const MAX_TTL_HOURS = 720

/** Normalized public snapshot base URL (always ends with `/`). */
export function publicBase(config = {}) {
  const raw = String(config.baseUrl || process.env.LIVESHARE_PUBLIC_BASE || DEFAULT_BASE)
  return raw.endsWith('/') ? raw : raw + '/'
}

/** Session id accepted by the generator script (also used as execFile arg, never a shell). */
export function validSessionId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(value)
}

/** Snapshot capability token format. */
export function validToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value)
}

/** Clamp the requested TTL (hours) into the supported range. */
export function normalizeTtl(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return DEFAULT_TTL_HOURS
  return Math.min(MAX_TTL_HOURS, Math.max(1, Math.round(n)))
}

/** Arguments for `scripts/liveshare-public-snapshot.mjs` (JSON mode). */
export function snapshotArgs({ sessionId, ttlHours, title }) {
  const args = ['--session', sessionId, '--json', '--ttl-hours', String(normalizeTtl(ttlHours))]
  const trimmed = typeof title === 'string' ? title.trim().slice(0, 80) : ''
  if (trimmed) args.push('--title', trimmed)
  return args
}

/** Public link for a token (HTML by default, plain text with `txt`). */
export function linkOf(base, token, txt = false) {
  return base + token + (txt ? '.txt' : '')
}

/** Turn stored snapshot metadata into the client JSON row. */
export function publicItem(meta, base, now = Date.now()) {
  return {
    token: meta.token,
    link: linkOf(base, meta.token),
    txtLink: linkOf(base, meta.token, true),
    title: meta.title || '',
    messages: Number(meta.messages) || 0,
    expiresAt: Number(meta.expiresAt) || 0,
    active: Number(meta.expiresAt) > now,
  }
}
