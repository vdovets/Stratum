#!/usr/bin/env node
/**
 * @file scripts/session-note.mjs
 * @role Обмен заметками между сессиями: «что я узнал, что тебе учесть».
 *       Не команда и не аудит: получатель решает сам; секретов нет.
 * @usage
 *   node scripts/session-note.mjs write --to <session-id|all> --topic "1.28.0" --text "…"
 *   node scripts/session-note.mjs read --to <session-id> [--ack] [--quiet]
 *   node scripts/session-note.mjs list [--topic "…"] [--json]
 *   node scripts/session-note.mjs ack <id>
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { emit, repoRoot } from './lib/spiral-events.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TTL_HOURS = 168
const SECRET_SHAPE = /(token|password|secret|cookie|api[_-]?key)\s*[:=]\s*\S+|\b(gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/i

function notesDir(root) {
  return join(root, '.cache', 'session-notes')
}

function loadNotes(root) {
  const dir = notesDir(root)
  if (!existsSync(dir)) return []
  const rows = []
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    try {
      const row = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (row && row.id && row.to && row.text) rows.push(row)
    } catch {
      // битая заметка не должна ломать чтение
    }
  }
  return rows
}

function alive(row, now = Date.now()) {
  return !row.expires || Date.parse(row.expires) > now
}

function visible(row, session) {
  if (!session) return true
  return row.to === 'all' || row.to === session
}

function parseArgs(argv) {
  const opts = {
    mode: argv[0] || 'help', to: '', topic: '', text: '', id: '',
    from: process.env.DSH_SESSION_ID || 'pid-' + process.pid,
    limit: 20, ttlHours: TTL_HOURS, ack: false, quiet: false, json: false,
    root: repoRoot(),
  }
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => argv[i + 1] || ''
    if (arg === '--to') { opts.to = value(); i += 1; continue }
    if (arg === '--topic') { opts.topic = value(); i += 1; continue }
    if (arg === '--text') { opts.text = value(); i += 1; continue }
    if (arg === '--from') { opts.from = value(); i += 1; continue }
    if (arg === '--limit') { opts.limit = Number(value()) || 20; i += 1; continue }
    if (arg === '--ttl-hours') { opts.ttlHours = Number(value()) || TTL_HOURS; i += 1; continue }
    if (arg === '--root') { opts.root = resolve(value()); i += 1; continue }
    if (arg === '--ack') { opts.ack = true; continue }
    if (arg === '--quiet') { opts.quiet = true; continue }
    if (arg === '--json') { opts.json = true; continue }
    if (arg === '--help' || arg === '-h') { opts.mode = 'help'; continue }
    if (arg.startsWith('--')) return { error: 'неизвестный флаг: ' + arg }
    if (!opts.id) { opts.id = arg; continue }
    return { error: 'лишний аргумент: ' + arg }
  }
  return opts
}

function help() {
  console.log([
    'использование: node scripts/session-note.mjs <команда>',
    '  write --to <session-id|all> --topic "…" --text "…" [--ttl-hours 168]',
    '  read --to <session-id> [--ack] [--quiet] [--json]',
    '  list [--topic "…"] [--json]',
    '  ack <id>',
  ].join('\n'))
}

function write(opts) {
  if (!opts.to || !opts.text) {
    console.error('write: нужны --to и --text')
    return 2
  }
  if (SECRET_SHAPE.test(opts.text)) {
    console.error('write: похоже на секрет; заметки — не место для ключей')
    return 2
  }
  const now = new Date()
  const id = now.getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  const row = {
    id,
    ts: now.toISOString(),
    from: String(opts.from).slice(0, 200),
    to: String(opts.to).slice(0, 200),
    topic: String(opts.topic || '').slice(0, 200),
    text: String(opts.text).slice(0, 4000),
    expires: new Date(now.getTime() + opts.ttlHours * 3600 * 1000).toISOString(),
    read: false,
  }
  mkdirSync(notesDir(opts.root), { recursive: true })
  writeFileSync(join(notesDir(opts.root), id + '.json'), JSON.stringify(row) + '\n')
  try {
    emit({
      type: 'note.sent',
      session: row.from,
      root: opts.root,
      data: { id: row.id, to: row.to, topic: row.topic, ttl_hours: opts.ttlHours },
    })
  } catch {
    // заметка важнее события: ошибка журнала не отменяет доставку
  }
  console.log(`заметка ${id} → ${row.to}${row.topic ? ' · ' + row.topic : ''}`)
  return 0
}

function render(rows) {
  return rows.map((row) => {
    const mark = row.read ? '✓' : '•'
    const topic = row.topic ? `[${row.topic}] ` : ''
    return `${mark} ${row.ts} · ${row.from} · ${topic}${row.text} (id ${row.id})`
  }).join('\n')
}

function read(opts) {
  const session = opts.to || process.env.DSH_SESSION_ID || ''
  const rows = loadNotes(opts.root)
    .filter((row) => alive(row) && visible(row, session) && !row.read)
    .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
    .slice(0, opts.limit)
  if (opts.ack) {
    for (const row of rows) {
      row.read = true
      writeFileSync(join(notesDir(opts.root), row.id + '.json'), JSON.stringify(row) + '\n')
      try {
        emit({
          type: 'note.read',
          session: process.env.DSH_SESSION_ID || opts.from,
          root: opts.root,
          data: { id: row.id, by: process.env.DSH_SESSION_ID || opts.from },
        })
      } catch {
        // прочтение не зависит от записи события
      }
    }
  }
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2))
  } else if (rows.length) {
    console.log(render(rows))
  } else if (!opts.quiet) {
    console.log('непрочитанных заметок нет')
  }
  return 0
}

function list(opts) {
  const rows = loadNotes(opts.root)
    .filter((row) => alive(row) && (!opts.topic || row.topic === opts.topic))
    .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
    .slice(0, opts.limit)
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2))
  } else if (rows.length) {
    console.log(render(rows))
  } else {
    console.log('заметок нет')
  }
  return 0
}

function ack(opts) {
  if (!opts.id) {
    console.error('ack: нужен id')
    return 2
  }
  const path = join(notesDir(opts.root), opts.id + '.json')
  if (!existsSync(path)) {
    console.error('ack: нет заметки ' + opts.id)
    return 1
  }
  const row = JSON.parse(readFileSync(path, 'utf8'))
  row.read = true
  writeFileSync(path, JSON.stringify(row) + '\n')
  try {
    emit({
      type: 'note.read',
      session: process.env.DSH_SESSION_ID || opts.from,
      root: opts.root,
      data: { id: row.id, by: process.env.DSH_SESSION_ID || opts.from },
    })
  } catch {
    // прочтение не зависит от записи события
  }
  console.log('заметка прочитана: ' + opts.id)
  return 0
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.error) { console.error(opts.error); return 2 }
  if (opts.mode === 'help') { help(); return 0 }
  if (opts.mode === 'write') return write(opts)
  if (opts.mode === 'read') return read(opts)
  if (opts.mode === 'list') return list(opts)
  if (opts.mode === 'ack') return ack(opts)
  console.error('неизвестная команда: ' + opts.mode)
  help()
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
