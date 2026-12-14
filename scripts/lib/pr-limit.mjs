/**
 * @file scripts/lib/pr-limit.mjs
 * @role Правило «не больше двух открытых PR на сессию» как проверка, а не текст.
 *       Сессия помечает свои PR строкой `session: <id>` в теле; по этой метке
 *       считается, сколько её PR открыто прямо сейчас. Соседние сессии не
 *       ограничены — у каждой своя метка (решение 14.12, S-2026-12-0096).
 */

export const LIMIT = 2

/** Метка сессии в теле PR: одна строка, без звёздочек и списков. */
export function sessionMarker(sessionId) {
  return 'session: ' + String(sessionId || '').trim()
}

/** Тело PR с меткой (идемпотентно: вторая метка не появляется). */
export function withSessionMarker(body, sessionId) {
  const id = String(sessionId || '').trim()
  if (!id) return body
  const text = String(body || '')
  if (new RegExp('^\\s*session:\\s*' + escapeRe(id) + '\\s*$', 'mi').test(text)) return text
  return text.replace(/\s+$/, '') + '\n\n' + sessionMarker(id) + '\n'
}

/** Сколько открытых PR принадлежат этой сессии. */
export function countSessionPrs(openPrs = [], sessionId = '') {
  const id = String(sessionId || '').trim()
  if (!id) return 0
  const re = new RegExp('^\\s*session:\\s*' + escapeRe(id) + '\\s*$', 'mi')
  return (Array.isArray(openPrs) ? openPrs : []).filter((pr) => re.test(String((pr && pr.body) || ''))).length
}

/**
 * Решение по лимиту.
 * @returns {{ok: boolean, count: number, limit: number, reason: string, bypassed?: string}}
 */
export function decideLimit({ openPrs = [], sessionId = '', bypass = '' } = {}) {
  const count = countSessionPrs(openPrs, sessionId)
  if (!String(sessionId || '').trim()) {
    return { ok: true, count, limit: LIMIT, reason: 'метки сессии нет — лимит не применяется' }
  }
  if (count < LIMIT) return { ok: true, count, limit: LIMIT, reason: `открытых PR сессии: ${count} из ${LIMIT}` }
  const reason = String(bypass || '').trim()
  if (reason.length >= 8) {
    return { ok: true, count, limit: LIMIT, reason: `обход лимита: ${reason}`, bypassed: reason }
  }
  return {
    ok: false,
    count,
    limit: LIMIT,
    reason: `у сессии уже ${count} открытых PR (лимит ${LIMIT}) — доведите предыдущий до мержа`,
  }
}

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
