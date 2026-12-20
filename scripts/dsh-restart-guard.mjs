#!/usr/bin/env node
/**
 * @file scripts/dsh-restart-guard.mjs
 * @role Страж рестарта `dsh`: проверяет, что рестарт никого не убьёт, и только
 *       потом (с `--apply`) перезапускает контейнер через API Portainer.
 * @exports checkRestart, restartCommand
 *
 * Зачем: 10.12.2026 рестарт из той самой сессии, в которой шла работа, уничтожил
 * ход агента и обещанное письмо со ссылкой не ушло; соседние сессии тоже могли
 * потерять ходы. Правило — в AGENTS.md, раздел «Рестарт DSH».
 *
 * Проверки:
 *  1. мост `/health`: `active` и `queued` — не должно быть чужой работы;
 *  2. `/api/session/list`: сессии с `running: true`. Чужая работа — отказ;
 *     своя собственная (DSH_SESSION_ID) — только с `--own-session`.
 *
 * Ничего не печатает из секретов: только имена, счётчики и идентификаторы сессий.
 *
 * Использование:
 *   node scripts/dsh-restart-guard.mjs            # проверка
 *   node scripts/dsh-restart-guard.mjs --own-session   # проверка, своя сессия допустима
 *   node scripts/dsh-restart-guard.mjs --apply [--own-session]
 */
import fs, { readdirSync, readlinkSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

// Конверт unary и разбор `session/list` — общий код бота: своя сборка конверта
// в скриптах осталась последней (проверка cookie переведена 10.12).
const require = createRequire(import.meta.url)
const { unary, sessionItems } = require('../projects/tgbridge/src/dsh/api.js')

const HEALTH = process.env.TGBRIDGE_HEALTH || 'http://tgbridge:8098/health'
const BASE_URL = (process.env.DSH_WEB_URL || 'https://agents.offlinenet.io').replace(/\/+$/, '')
const COOKIE_FILE = process.env.DSH_COOKIE_FILE || '/workspace/.tmp/dsh-cookie'
// Сборка индекса памяти считается идущей, если partial обновлялся в эти секунды.
const BUILD_FRESH_SEC = 900
const MEMORY_LOCK = process.env.MEMORY_LOCK_FILE || '/tmp/memory-search.lock'
const PORTAINER_TOKEN = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
const PORTAINER_RESTART = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/restart'

/**
 * Решение по собранным фактам: можно ли рестартить.
 * @param {{active:number, queued:number, runningOthers:string[], runningOwn:boolean, allowOwnSession:boolean,
 *   memoryIndexBuilding?:boolean, memoryPartialAgeSec?:number}} input
 * @returns {{ok:boolean, reasons:string[], warnings:string[]}}
 */
export function checkRestart(input) {
  const reasons = []
  const warnings = []
  // Пропущенная проверка — не «чисто»: без cookie или без /health мы не знаем,
  // что в контуре идут ходы. Инцидент 10.12 показал цену такого «зелёного».
  if (input.healthUnknown) {
    if (input.allowBlind) warnings.push('мост недоступен: active/queued не проверены (--allow-blind)')
    else reasons.push('мост недоступен: active/queued не проверены (нужен --allow-blind, если это осознанно)')
  }
  if (input.sessionsUnknown) {
    if (input.allowBlind) warnings.push('сессии не проверены: нет cookie или API ответил не 200 (--allow-blind)')
    else reasons.push('сессии не проверены: нет cookie или API ответил не 200 (нужен --allow-blind, если это осознанно)')
  }
  if (input.active > 0) reasons.push(`мост: active ${input.active} — идёт чужой ход`)
  if (input.queued > 0) reasons.push(`мост: queued ${input.queued} — есть очередь`)
  if (input.runningOthers.length > 0) reasons.push(`идут ходы в других сессиях: ${input.runningOthers.join(', ')}`)
  // С 14.12 сборка индекса идёт в отдельном сервисе memory-index и рестарт dsh её
  // не рвёт — предупреждение оставлено сведениями (и точным для CONTAINER=dsh:
  // аварийный путь по-прежнему живёт внутри агентского контейнера).
  // Индекс при обрыве не портится (атомарная запись и partial), но таймер начнёт заново.
  if (input.memoryIndexBuilding) {
    const age = Number.isFinite(input.memoryPartialAgeSec) ? `, файл обновлялся ${input.memoryPartialAgeSec} с назад` : ''
    warnings.push(`идёт сборка индекса памяти (.cache/memory-index.json.partial${age}) — рестарт dsh её не рвёт (сборка в memory-index), но при CONTAINER=dsh прервёт`)
  }
  if (input.runningOwn) {
    if (input.allowOwnSession) warnings.push('рестарт из сессии, в которой идёт работа: текущий ход погибнет')
    else reasons.push('рестарт из сессии, в которой идёт работа (нужен --own-session, если так и задумано)')
  }
  return { ok: reasons.length === 0, reasons, warnings }
}

/**
 * Идёт ли сборка индекса памяти: partial-файл есть и обновлялся недавно.
 * Свежесть нужна, чтобы давний partial после упавшей сборки не блокировал вечно.
 * @param {string} file
 * @param {number} [now]
 * @returns {{building:boolean, ageSec:number|null}}
 */
export function memoryIndexState(file, now = Date.now(), { lock = MEMORY_LOCK, procDir = '/proc' } = {}) {
  let fresh = false
  let ageSec = null
  try {
    const { mtimeMs } = statSync(file)
    ageSec = Math.max(0, Math.round((now - mtimeMs) / 1000))
    fresh = ageSec <= BUILD_FRESH_SEC
  } catch { /* partial нет — возможно, сборка только началась */ }
  // Между контрольными точками partial не обновляется, а сборка идёт: смотрим,
  // держит ли кто-то замок сборки (flock держит файл открытым).
  if (fresh) return { building: true, ageSec }
  const held = lockHolder(lock, procDir)
  return { building: held, ageSec }
}

/** Держит ли кто-то замок сборки памяти: ищем файл замка среди fd процессов. */
export function lockHolder(lock, procDir = '/proc') {
  let pids = []
  try { pids = readdirSync(procDir).filter((name) => /^\d+$/.test(name)) } catch { return false }
  for (const pid of pids) {
    const fdDir = join(procDir, pid, 'fd')
    let fds = []
    try { fds = readdirSync(fdDir) } catch { continue }
    for (const fd of fds) {
      try {
        if (readlinkSync(join(fdDir, fd)) === lock) return true
      } catch { /* процесс исчез — нормально */ }
    }
  }
  return false
}

/** Сколько сессий с running:true, кроме своей, и есть ли своя. */
function splitRunning(items, selfId) {
  const running = items.filter(item => item?.running === true)
  const others = running.filter(item => item.sessionId !== selfId).map(item => item.sessionId)
  return { runningOthers: others, runningOwn: running.some(item => item.sessionId === selfId) }
}

async function readHealth() {
  try {
    const res = await fetch(HEALTH, { signal: AbortSignal.timeout(4000) })
    const body = await res.json()
    return { active: Number(body.active ?? 0), queued: Number(body.queued ?? 0) }
  } catch {
    return { active: 0, queued: 0, unavailable: true }
  }
}

async function readSessions() {
  if (!fs.existsSync(COOKIE_FILE)) return { items: [], skipped: `нет cookie ${COOKIE_FILE}` }
  const cookie = fs.readFileSync(COOKIE_FILE, 'utf8').trim()
  // Конверт собирает `unary` из api.js — одна копия протокола на репозиторий.
  const res = await unary({
    baseUrl: BASE_URL, cookie, endpoint: 'session/list', args: { _request: {} }, timeoutMs: 8000,
  })
  if (!res.ok) return { items: [], skipped: `session/list ответил ${res.status}` }
  return { items: sessionItems(res.value) }
}

function restartContainer() {
  const key = fs.readFileSync(PORTAINER_TOKEN, 'utf8').trim()
  execFileSync('curl', [
    '-s', '-o', '/dev/null', '-w', '%{http_code}',
    '-X', 'POST', '-H', `X-API-Key: ${key}`, PORTAINER_RESTART,
  ], { encoding: 'utf8' })
}

async function main(argv) {
  const apply = argv.includes('--apply')
  const allowOwnSession = argv.includes('--own-session')
  const allowBlind = argv.includes('--allow-blind')
  const selfId = process.env.DSH_SESSION_ID
  const health = await readHealth()
  const sessions = await readSessions()
  const { runningOthers, runningOwn } = splitRunning(sessions.items, selfId)
  // Сборка индекса памяти: partial-файл обновляется, пока идёт сборка.
  const partial = join(process.env.MEMORY_CACHE_DIR || '/workspace/.cache', 'memory-index.json.partial')
  const memoryPartial = memoryIndexState(partial)
  const verdict = checkRestart({
    ...health,
    memoryIndexBuilding: memoryPartial.building,
    memoryPartialAgeSec: memoryPartial.ageSec,
    healthUnknown: health.unavailable === true,
    sessionsUnknown: sessions.skipped !== undefined,
    runningOthers,
    runningOwn,
    allowOwnSession,
    allowBlind,
  })

  console.log(`мост: active ${health.active ?? 0}, queued ${health.queued ?? 0}${health.unavailable ? ' (недоступен — проверка НЕ выполнена)' : ''}`)
  if (memoryPartial.building) {
    console.log(`индекс памяти: идёт сборка (partial обновлялся ${memoryPartial.ageSec} с назад)`)
  }
  console.log(`сессии с ходом: ${sessions.items.filter(item => item?.running === true).length}${sessions.skipped ? ` (проверка пропущена: ${sessions.skipped})` : ''}`)
  for (const reason of verdict.reasons) console.log(`ОТКАЗ: ${reason}`)
  for (const warning of verdict.warnings) console.log(`ВНИМАНИЕ: ${warning}`)
  if (!verdict.ok) {
    console.log('рестарт не выполняется: дождитесь тишины или делайте его из отдельной сессии/Portainer')
    return 1
  }
  if (!apply) {
    console.log('проверки пройдены; с --apply контейнер будет перезапущен')
    return 0
  }
  restartContainer()
  console.log('перезапуск отправлен: дальше новая сессия (или владелец) проверяет вход и граф')
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
