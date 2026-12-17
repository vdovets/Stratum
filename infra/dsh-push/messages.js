/**
 * @file messages.js
 * @role What becomes a notification: filtering, wording, throttling and the
 *   «человек уже смотрит» gate. Every rule here is a pure function so the
 *   question «а что мне вообще придёт на телефон» answers in a test, not in a
 *   debug session on a working server.
 * @exports DEFAULT_RULES, TURN_END_NOTIFY, OPEN_ACTION, buildTurnEnd, buildApproval,
 *   plainPreview, buildQuestion, buildJobSettled, buildToolError, buildTest, sessionLabel,
 *   createThrottle, createPresence, isSubagent, clip, plainPreview
 * @uses —
 * @invariants
 * - A filter never invents a notification: unknown event kinds return null.
 * - Nothing personal (file paths outside the workspace root, tool arguments)
 *   is copied into the body; only a short preview of what the agent said.
 */

/** Какие концы хода будят телефон. `aborted` — владелец сам нажал «стоп». */
export const TURN_END_NOTIFY = new Set(['completed', 'error', 'max-tokens'])

/** Правила по умолчанию; владелец меняет их в профиле, а не в коде. */
export const DEFAULT_RULES = {
  /** Конец хода агента: главный повод разбудить. */
  turnEnd: true,
  /** Вопрос подтверждения — агент стоит и ждёт «да». */
  approval: true,
  /** Вопрос агента (`ask_user_question`). */
  question: true,
  /** Фоновое задание закончилось, и результат никто не ждал. */
  jobSettled: true,
  /** Ошибки отдельных инструментов: по умолчанию тихо, агент лечит сам. */
  toolError: false,
}

/** Заголовок приложения в уведомлении; iOS показывает его как имя приложения. */
const APP = 'Стратум'

/** Кнопка в уведомлении (Web Push Notifications actions; iOS их не показывает). */
const OPEN_ACTION = Object.freeze({ action: 'open', title: 'Открыть сессию' })

/**
 * Обрезать строку по границе слова, чтобы превью в уведомлении не рвалось.
 * @param {string} text
 * @param {number} limit
 * @returns {string}
 */
export function clip(text, limit = 140) {
  const flat = String(text ?? '').replaceAll(/\s+/g, ' ').trim()
  if (flat.length <= limit) return flat
  const cut = flat.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/**
 * Превью ответа для уведомления: убрать разметку и код.
 * На экране блокировки ```` ``` ````, `**` и JSON-обрывки читаются как мусор —
 * владелец должен увидеть фразу, а не начало листинга.
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
export function plainPreview(text, limit = 120) {
  const flat = String(text ?? '')
    .replaceAll(/```[\s\S]*?```/gu, ' ')
    .replaceAll(/`([^`]+)`/gu, '$1')
    .replaceAll(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replaceAll(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replaceAll(/^\s{0,3}#{1,6}\s+/gmu, ' ')
    .replaceAll(/^\s*[-*+]\s+/gmu, ' ')
    .replaceAll(/[*_~]{1,3}/gu, '')
    .replaceAll(/\s+/gu, ' ')
    .trim()
  return clip(flat, limit)
}

/**
 * Понятное имя сессии: заголовок из `sessionTitle`, иначе папка сессии.
 * @param {{ title?: string|null, cwd?: string|null, id?: string }} session
 * @returns {string}
 */
export function sessionLabel(session = {}) {
  if (typeof session.title === 'string' && session.title.trim() !== '') return clip(session.title, 40)
  const cwd = typeof session.cwd === 'string' ? session.cwd.replace(/\/+$/u, '') : ''
  if (cwd !== '') return cwd.slice(cwd.lastIndexOf('/') + 1) || cwd
  return typeof session.id === 'string' ? `сессия ${session.id.slice(0, 8)}` : 'сессия'
}

/**
 * Уведомляем ли о сессии: субагентские сессии — внутренняя работа агента.
 * @param {{ origin?: string }} header заголовок журнала сессии
 * @returns {boolean}
 */
export function isSubagent(header = {}) {
  return header.origin === 'subagent'
}

/**
 * @param {string} kind `reason.kind` из `turn/end`
 * @returns {boolean}
 */
export function turnEndNotifies(kind) {
  return TURN_END_NOTIFY.has(kind)
}

/**
 * Уведомление «ход закончился».
 * @param {{ kind: string, error?: { code?: string, message?: string } }} reason
 * @param {{ label: string, preview?: string, sessionId: string }} where
 * @returns {{ title: string, body: string, tag: string, sessionId: string,
 *   urgency: string, icon: string } | null}
 */
export function buildTurnEnd(reason, where) {
  if (!turnEndNotifies(reason?.kind)) return null
  const base = { tag: `turn:${where.sessionId}`, sessionId: where.sessionId, icon: '/icon-192.png', actions: [OPEN_ACTION] }
  if (reason.kind === 'error') {
    const code = reason.error?.code ? `${reason.error.code}: ` : ''
    return {
      ...base,
      title: `${APP} — ход упал`,
      body: clip(`${where.label}. ${code}${reason.error?.message ?? 'причина не названа'}`, 180),
      urgency: 'high',
    }
  }
  if (reason.kind === 'max-tokens') {
    return {
      ...base,
      title: `${APP} — ход обрезан`,
      body: clip(`${where.label}. Достигнут лимит токенов: ответ не дописан.`, 180),
      urgency: 'normal',
    }
  }
  const preview = where.preview ? plainPreview(where.preview) : ''
  return {
    ...base,
    title: `${APP} — агент закончил`,
    body: preview === '' ? `${where.label}: ход завершён.` : `${where.label}: ${preview}`,
    urgency: 'normal',
  }
}

/**
 * Уведомление «нужно подтверждение».
 * @param {{ toolName?: string, reason?: string, displayReason?: Record<string,string> }} request
 * @param {{ label: string, sessionId: string }} where
 * @returns {{ title: string, body: string, tag: string, sessionId: string, urgency: string, icon: string }}
 */
export function buildApproval(request, where) {
  const why = request.reason ?? request.displayReason?.ru ?? request.displayReason?.en ?? ''
  const tool = request.toolName ?? 'действие'
  return {
    title: `${APP} — нужно подтверждение`,
    body: clip(`${where.label}. ${tool}${why === '' ? '' : `: ${why}`}`, 180),
    tag: `approval:${where.sessionId}`,
    sessionId: where.sessionId,
    urgency: 'high',
    icon: '/icon-192.png',
    actions: [OPEN_ACTION],
  }
}

/**
 * Уведомление «агент спрашивает».
 * @param {{ questions?: Array<{ question?: string }> }} request
 * @param {{ label: string, sessionId: string }} where
 * @returns {{ title: string, body: string, tag: string, sessionId: string, urgency: string, icon: string }}
 */
export function buildQuestion(request, where) {
  const first = Array.isArray(request?.questions) ? request.questions[0]?.question : ''
  return {
    title: `${APP} — агент спрашивает`,
    body: clip(`${where.label}. ${first || 'Нужен ответ, чтобы продолжить.'}`, 180),
    tag: `question:${where.sessionId}`,
    sessionId: where.sessionId,
    urgency: 'high',
    icon: '/icon-192.png',
    actions: [OPEN_ACTION],
  }
}

/**
 * Уведомление «фоновое задание закончилось».
 * @param {{ id?: string, label?: string, status?: string }} job
 * @param {{ label: string, sessionId: string, preview?: string }} where
 * @returns {{ title: string, body: string, tag: string, sessionId: string, urgency: string, icon: string }}
 */
export function buildJobSettled(job, where) {
  const name = job?.label ?? job?.id ?? 'задание'
  const tail = where.preview ? `: ${clip(where.preview, 90)}` : ''
  return {
    title: `${APP} — фоновое задание закончилось`,
    body: clip(`${where.label}. ${name} — ${job?.status ?? 'завершено'}${tail}`, 180),
    tag: `job:${job?.id ?? where.sessionId}`,
    sessionId: where.sessionId,
    urgency: 'normal',
    icon: '/icon-192.png',
    actions: [OPEN_ACTION],
  }
}

/**
 * Уведомление об ошибке инструмента (по умолчанию выключено правилом).
 * @param {{ name?: string, code?: string, reason?: string }} result
 * @param {{ label: string, sessionId: string }} where
 * @returns {{ title: string, body: string, tag: string, sessionId: string, urgency: string, icon: string }}
 */
export function buildToolError(result, where) {
  return {
    title: `${APP} — ошибка инструмента`,
    body: clip(`${where.label}. ${result.name ?? 'инструмент'}: ${result.code ?? result.reason ?? 'ошибка'}`, 180),
    tag: `tool:${where.sessionId}`,
    sessionId: where.sessionId,
    urgency: 'low',
    icon: '/icon-192.png',
    actions: [OPEN_ACTION],
  }
}

/**
 * Тестовое уведомление из экрана настроек.
 * @param {Date} [now]
 * @returns {{ title: string, body: string, tag: string, urgency: string, icon: string }}
 */
export function buildTest(now = new Date()) {
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' })
  return {
    title: `${APP} — уведомления включены`,
    body: `Это проверка канала. Время: ${time}.`,
    tag: 'test',
    urgency: 'normal',
    icon: '/icon-192.png',
  }
}

/**
 * Склейка: одно уведомление на сессию за окно. Без этого поток событий одного
 * хода превращается в очередь вибраций.
 * @param {{ windowMs?: number, now?: () => number }} [options]
 * @returns {{ allow: (key: string) => boolean, reset: () => void, snapshot: () => Record<string, number> }}
 */
export function createThrottle(options = {}) {
  const windowMs = options.windowMs ?? 20_000
  const now = options.now ?? Date.now
  const last = new Map()
  return {
    allow(key) {
      const stamp = now()
      const previous = last.get(key)
      if (previous !== undefined && stamp - previous < windowMs) return false
      last.set(key, stamp)
      return true
    },
    reset() {
      last.clear()
    },
    snapshot() {
      return Object.fromEntries(last)
    },
  }
}

/**
 * «Человек и так смотрит»: клиент шлёт heartbeat, пока вкладка видима.
 * Молчим, если видимость была меньше `quietMs` назад.
 * @param {{ quietMs?: number, now?: () => number }} [options]
 * @returns {{ seen: () => void, hidden: () => void, quiet: () => boolean, lastSeen: () => number|undefined }}
 */
export function createPresence(options = {}) {
  const quietMs = options.quietMs ?? 60_000
  const now = options.now ?? Date.now
  let lastSeen
  return {
    seen() {
      lastSeen = now()
    },
    hidden() {
      lastSeen = undefined
    },
    quiet() {
      return lastSeen !== undefined && now() - lastSeen < quietMs
    },
    lastSeen() {
      return lastSeen
    },
  }
}
