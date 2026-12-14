#!/usr/bin/env node
/**
 * @file scripts/session-claim.mjs
 * @role Общая карта «кто что трогает»: сессия заявляет пути и тему, остальные видят
 *       это в preflight и не начинают ту же работу второй раз.
 * @exports liveClaims, overlaps, overlap, main
 *
 * Зачем: 13.12 портальная сессия шесть раз ребейзила и пересобирала одну строку,
 *      потому что соседние сессии в это время меняли те же файлы, а «кто где» жило
 *      только в чате. Карта делает это фактом: claim с TTL, видимый всем сессиям.
 *
 * Где живёт: `.cache/session-claims/<id>.json` — общий том, вне git (как снимок
 *      таймера): карта нужна живым сессиям, а не истории git, и не пачкает дерево.
 *
 * Использование:
 *   node scripts/session-claim.mjs --claim "docs/portal/,scripts/portal-sync.mjs" \
 *        --topic "портал: страница бота" [--session <id>] [--ttl 90]
 *   node scripts/session-claim.mjs --list
 *   node scripts/session-claim.mjs --check docs/portal/bot-features.md   # код 1 — занято
 *   node scripts/session-claim.mjs --release
 *
 * Коды: 0 — свободно/сделано; 1 — путь занят живой сессией; 2 — аргументы/файлы.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { emit, repoRoot } from './lib/spiral-events.mjs'

// Общий корень, как у журнала: заявка из worktree видна соседям, а не только себе.
const DEFAULT_ROOT = repoRoot()
const DEFAULT_TTL = 90
/** Каталог карты; `--root` нужен тестам. */
export function claimsDir(root = DEFAULT_ROOT) {
  return join(root, '.cache', 'session-claims')
}

/**
 * Сколько непрочитанных заметок адресовано сессии заявки (включая `all`).
 * Текст не читаем — только счётчик: карта остаётся картой.
 */
export function notesForClaim(claim, { root = DEFAULT_ROOT, now = Date.now() } = {}) {
  const session = claim.session || claim.id
  let names = []
  try {
    names = readdirSync(join(root, '.cache', 'session-notes')).filter((name) => name.endsWith('.json'))
  } catch {
    return 0
  }
  let count = 0
  for (const name of names) {
    try {
      const row = JSON.parse(readFileSync(join(root, '.cache', 'session-notes', name), 'utf8'))
      if (!row || row.read) continue
      if (row.to !== 'all' && row.to !== session) continue
      if (row.expires && Date.parse(row.expires) <= now) continue
      count += 1
    } catch {
      // битая заметка не считается
    }
  }
  return count
}

/**
 * Живые заявки: читает JSON-файлы и отбрасывает истёкшие и битые.
 * @returns {Array<{id:string, session:string, topic:string, paths:string[], branch:string,
 *   ts:number, ttl:number, pid:number}>}
 */
export function liveClaims({ root = DEFAULT_ROOT, now = Date.now() } = {}) {
  const dir = claimsDir(root)
  let names = []
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.json'))
  } catch {
    return []
  }
  const claims = []
  for (const name of names) {
    try {
      const claim = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (!claim || !Array.isArray(claim.paths)) continue
      const age = now - Number(claim.ts || 0)
      if (age > Number(claim.ttl || DEFAULT_TTL) * 60 * 1000) continue
      claims.push({ id: name.replace(/\.json$/, ''), ...claim })
    } catch {
      // битый файл — не повод падать: следующая заявка его перезапишет
    }
  }
  return claims.sort((a, b) => b.ts - a.ts)
}

/** Пересечение заявленных путей: префикс в любую сторону. */
export function overlaps(a, b) {
  const left = String(a).replace(/\/$/, '')
  const right = String(b).replace(/\/$/, '')
  return left === right || left.startsWith(right + '/') || right.startsWith(left + '/')
}

/** Кто из живых заявок держит эти пути (кроме своей). */
export function overlap(paths, claims, { session = null } = {}) {
  const hits = []
  for (const claim of claims) {
    if (session && claim.session === session) continue
    const hit = claim.paths.filter((own) => paths.some((wanted) => overlaps(own, wanted)))
    if (hit.length) hits.push({ claim, paths: hit })
  }
  return hits
}

function parseArgs(argv) {
  const opts = { mode: null, paths: [], topic: '', session: '', ttl: DEFAULT_TTL, root: DEFAULT_ROOT, now: Date.now() }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => argv[i + 1] || ''
    if (arg === '--claim') { opts.mode = 'claim'; opts.paths = value().split(',').map((p) => p.trim()).filter(Boolean); i += 1 }
    else if (arg === '--check') { opts.mode = 'check'; opts.paths.push(value()); i += 1 }
    else if (arg === '--release') opts.mode = 'release'
    else if (arg === '--list') opts.mode = 'list'
    else if (arg === '--topic') { opts.topic = value(); i += 1 }
    else if (arg === '--session') { opts.session = value(); i += 1 }
    else if (arg === '--ttl') { opts.ttl = Number(value()) || DEFAULT_TTL; i += 1 }
    else if (arg === '--root') { opts.root = resolve(value()); i += 1 }
    else if (arg === '--help' || arg === '-h') opts.mode = 'help'
    else if (arg.startsWith('--')) return { error: 'неизвестный флаг: ' + arg }
  }
  return opts
}

/** Идентификатор сессии: явный, иначе имя ветки, иначе pid. */
function sessionId(opts) {
  if (opts.session) return opts.session
  if (process.env.DSH_SESSION_ID) return process.env.DSH_SESSION_ID
  return 'pid-' + process.pid
}

/** Событие — факт для панели, а не условие заявки: ошибка записи не ломает claim. */
function record(type, session, data) {
  try {
    emit({ type, session, data })
  } catch (error) {
    if (process.env.SPIRAL_EVENTS_DEBUG) console.error('событие ' + type + ': ' + error.message)
  }
}
export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.error) {
    console.error(opts.error)
    return 2
  }
  if (opts.mode === 'help' || !opts.mode) {
    console.log('session-claim: --claim "<пути>" --topic "<тема>" | --list | --check <путь> | --release')
    return opts.mode === 'help' ? 0 : 2
  }
  if (opts.mode === 'list') {
    const claims = liveClaims(opts)
    if (!claims.length) {
      console.log('карта сессий пуста: никто ничего не заявил (или заявки истекли)')
      return 0
    }
    for (const claim of claims) {
      const age = Math.round((opts.now - claim.ts) / 60000)
      const notes = notesForClaim(claim, { root: opts.root, now: opts.now })
      console.log(`${claim.id} · ${claim.topic || 'без темы'} · ${claim.paths.join(', ')} · ${age} мин · заметок: ${notes}`)
    }
    return 0
  }
  if (opts.mode === 'check') {
    const hits = overlap(opts.paths, liveClaims(opts))
    if (!hits.length) {
      console.log('свободно: ' + opts.paths.join(', '))
      return 0
    }
    for (const hit of hits) {
      console.log(`занято: ${hit.paths.join(', ')} — ${hit.claim.topic} (${hit.claim.id})`)
      record('claim.overlap', sessionId(opts), {
        stage: 'check',
        paths: hit.paths,
        heldBy: hit.claim.id,
        heldTopic: hit.claim.topic || 'без темы',
        heldPaths: hit.claim.paths || [],
      })
    }
    return 1
  }
  if (opts.mode === 'claim') {
    if (!opts.paths.length) {
      console.error('нужен хотя бы один путь: --claim "docs/portal/"')
      return 2
    }
    const id = sessionId(opts)
    const hits = overlap(opts.paths, liveClaims(opts), { session: id })
    if (hits.length) {
      for (const hit of hits) {
        console.log(`уже занято: ${hit.paths.join(', ')} — ${hit.claim.topic} (${hit.claim.id})`)
        record('claim.overlap', id, {
          stage: 'claim',
          paths: hit.paths,
          heldBy: hit.claim.id,
          heldTopic: hit.claim.topic || 'без темы',
          heldPaths: hit.claim.paths || [],
        })
      }
      console.log('заявка не записана: сначала договоритесь или сузьте пути')
      return 1
    }
    const dir = claimsDir(opts.root)
    mkdirSync(dir, { recursive: true })
    const claim = {
      session: id, topic: opts.topic, paths: opts.paths, ttl: opts.ttl, ts: opts.now,
    }
    writeFileSync(join(dir, id + '.json'), JSON.stringify(claim, null, 2) + '\n')
    record('session.start', id, { topic: opts.topic || 'без темы', paths: opts.paths, ttl: opts.ttl })
    console.log(`заявлено: ${opts.paths.join(', ')} (${id}, ${opts.ttl} мин)`)
    return 0
  }
  if (opts.mode === 'release') {
    const id = sessionId(opts)
    try {
      rmSync(join(claimsDir(opts.root), id + '.json'))
      console.log('заявка снята: ' + id)
    } catch {
      console.log('снимать нечего: ' + id)
    }
    return 0
  }
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
