/**
 * @file scripts/lib/kuma-monitor-core.mjs
 * @role Чистые правки карточки монитора Kuma: какие поля меняются и что попадает
 *       в editMonitor. Вынесено из CLI, чтобы проверялось тестом без socket.io.
 * @exports applyMonitorEdits, parseResend
 *
 * Почему полная карточка: `editMonitor` сохраняет объект целиком, а `monitorList`
 * отдаёт сокращённые записи. Если взять её и добавить одно поле, Kuma запишет
 * объект без остальных — так можно случайно обнулить retries или resend.
 */

/**
 * Разобрать значение `--resend`: целое число проверок/минут ≥ 0, 0 — выключено.
 * @param raw — строка из аргументов
 * @returns число или null, если аргумент не передан
 */
function parseResend(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0 || value > 10000) {
    throw new Error(`--resend: нужно целое число 0…10000, получено «${raw}»`)
  }
  return value
}

/**
 * Собрать карточку для editMonitor: меняются только переданные поля.
 * @param current — полная карточка из getMonitor
 * @param edits — { url?, name?, resend? }
 * @returns { next, changed } — новая карточка и список изменённых полей
 */
function applyMonitorEdits(current, { url = '', name = '', resend = null } = {}) {
  if (!current || typeof current !== 'object') throw new Error('нет карточки монитора')
  const next = { ...current }
  const changed = []
  if (typeof url === 'string' && url) {
    next.url = url
    changed.push('url')
  }
  if (typeof name === 'string' && name) {
    next.name = name
    changed.push('name')
  }
  const value = parseResend(resend)
  if (value !== null) {
    next.resendInterval = value
    changed.push('resendInterval')
  }
  if (!changed.length) throw new Error('нечего менять: укажи --url, --name или --resend')
  return { next, changed }
}

export { applyMonitorEdits, parseResend }
