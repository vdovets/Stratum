#!/usr/bin/env node
/**
 * @file scripts/spiral-event.mjs
 * @role CLI шины Спирали: записать событие, прочитать журнал, показать сводку.
 * @usage
 *   node scripts/spiral-event.mjs emit guard.finding --field guard=logic --field findings=2 --field p1=0
 *   node scripts/spiral-event.mjs guard logic --findings 2 --p1 0
 *   node scripts/spiral-event.mjs read --limit 10
 *   node scripts/spiral-event.mjs stats --since-hours 24
 * @invariants Журнал один — `var/spiral/events.jsonl` (контракт `docs/spiral/events.md`).
 *             Значения `--field` — факты, не секреты; ключи token/password/secret запрещены.
 */
import { emit, read, stats, summarize, eventsPath, repoRoot } from './lib/spiral-events.mjs'

const USAGE = [
  'использование: node scripts/spiral-event.mjs <команда> [флаги]',
  '  emit <тип> [--field k=v ...] [--data \'{"k":"v"}\'] [--session id] [--root путь]',
  '  guard <logic|navigator|methodist> [--findings N] [--p1 N] [--note "…"]',
  '  read [--limit N] [--type t] [--module m] [--since-hours N] [--json]',
  '  stats [--since-hours N] [--json]',
  '  help',
  '',
  'типы: session.start, diff.touched, guard.finding, claim.overlap, deploy.ok',
].join('\n')

const argv = process.argv.slice(2)
const mode = argv[0] || 'help'

function fail(message, code = 2) {
  console.error('ошибка: ' + message)
  console.error(USAGE)
  process.exit(code)
}

function valueAt(index, flag) {
  const value = argv[index]
  if (value === undefined || value.startsWith('--')) fail(`${flag}: нужно значение`)
  return value
}

// Поля-факты остаются строками: короткий коммит из одних цифр — не число.
const STRING_FIELDS = new Set([
  'commit', 'version', 'target', 'branch', 'guard', 'stage', 'topic', 'note',
  'result', 'session', 'backup',
])

function coerce(key, value) {
  if (STRING_FIELDS.has(key)) return value
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return value
}

function stamp(iso) {
  const text = String(iso || '')
  if (text.length < 16) return text || '—'
  return `${text.slice(8, 10)}.${text.slice(5, 7)} ${text.slice(11, 16)}`
}

function emitMode() {
  const type = argv[1]
  if (!type || type.startsWith('--')) fail('emit: нужен тип события')
  let data = {}
  let session = ''
  let root = repoRoot()
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') { root = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--session') { session = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--data') {
      const raw = valueAt(i + 1, arg)
      let parsed
      try { parsed = JSON.parse(raw) } catch { fail('--data: не JSON') }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('--data: нужен JSON-объект')
      data = { ...data, ...parsed }
      i += 1
      continue
    }
    if (arg === '--field') {
      const pair = valueAt(i + 1, arg)
      const eq = pair.indexOf('=')
      if (eq < 1) fail('--field: нужен вид k=v')
      const key = pair.slice(0, eq)
      data[key] = coerce(key, pair.slice(eq + 1))
      i += 1
      continue
    }
    fail('emit: неизвестный флаг ' + arg)
  }
  let record
  try {
    record = emit({ type, data, session, root })
  } catch (error) {
    fail(error.message, 1)
  }
  console.log(`записано: ${record.type} · ${record.module} · ${record.session}`)
}

function guardMode() {
  const guard = argv[1]
  if (!guard || guard.startsWith('--')) fail('guard: нужно имя стража')
  let findings = 0
  let p1 = 0
  let note = ''
  let session = ''
  let root = repoRoot()
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--findings') { findings = Number(valueAt(i + 1, arg)); i += 1; continue }
    if (arg === '--p1') { p1 = Number(valueAt(i + 1, arg)); i += 1; continue }
    if (arg === '--note') { note = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--session') { session = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--root') { root = valueAt(i + 1, arg); i += 1; continue }
    fail('guard: неизвестный флаг ' + arg)
  }
  // Без пометки следующий прогон видит только числа (S-2026-12-0096, находка Логика 14.12).
  if (!note || note.trim().length < 4) {
    fail('guard: нужна пометка — --note "класс: что нашли" (иначе следующий прогон видит только число)')
  }
  const data = { guard, findings, p1, note: note.trim() }
  try {
    emit({ type: 'guard.finding', data, session, root })
  } catch (error) {
    fail(error.message, 1)
  }
  console.log(`записано: guard.finding · ${guard} · находок ${findings} · P1 ${p1}`)
}

function commonReadOptions() {
  let root = repoRoot()
  let limit = 0
  let type = ''
  let module = ''
  let sinceHours = 0
  let json = false
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') { root = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--limit') { limit = Number(valueAt(i + 1, arg)); i += 1; continue }
    if (arg === '--type') { type = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--module') { module = valueAt(i + 1, arg); i += 1; continue }
    if (arg === '--since-hours') { sinceHours = Number(valueAt(i + 1, arg)); i += 1; continue }
    if (arg === '--json') { json = true; continue }
    fail(`${mode}: неизвестный флаг ${arg}`)
  }
  return { root, limit, type, module, sinceHours, json }
}

function readMode() {
  const opts = commonReadOptions()
  const since = opts.sinceHours > 0 ? Date.now() - opts.sinceHours * 3600 * 1000 : null
  const rows = read({
    root: opts.root,
    limit: opts.limit > 0 ? opts.limit : 20,
    type: opts.type,
    module: opts.module,
    since,
  })
  if (!rows.length) {
    console.log('событий нет')
    return
  }
  for (const row of rows) {
    if (opts.json) {
      console.log(JSON.stringify(row))
      continue
    }
    const extra = summarize(row)
    console.log(`${stamp(row.ts)} · ${row.type} · ${row.module} · ${String(row.session).slice(-8)}${extra ? ' · ' + extra : ''}`)
  }
}

function statsMode() {
  const opts = commonReadOptions()
  const hours = opts.sinceHours > 0 ? opts.sinceHours : 24
  const result = stats({ root: opts.root, since: Date.now() - hours * 3600 * 1000 })
  if (opts.json) {
    console.log(JSON.stringify(result))
    return
  }
  const modules = Object.entries(result.byModule)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name} ${count}`)
    .join(', ')
  const last = result.last ? `; последнее: ${stamp(result.last.ts)} · ${result.last.type}` : ''
  console.log(`события Спирали: ${result.hits} за ${hours} ч, ${result.total} всего`
    + (modules ? `; модули: ${modules}` : '') + last)
}

if (mode === 'emit') emitMode()
else if (mode === 'guard') guardMode()
else if (mode === 'read') readMode()
else if (mode === 'stats') statsMode()
else if (mode === 'help' || mode === '--help' || mode === '-h') console.log(USAGE)
else fail('неизвестная команда: ' + mode)

// Путь журнала виден только в help: в обычном выводе не шумим.
if (mode === 'help' || mode === '--help' || argv.includes('--path')) {
  console.log('\nжурнал: ' + eventsPath())
}
