#!/usr/bin/env node
/**
 * @file scripts/program.mjs
 * @role Карта программы: изменить статус пункта, дописать журнал, проверить план.
 * @usage
 *   node scripts/program.mjs set E0.6 doing --note "..." [--evidence путь ...]
 *   node scripts/program.mjs log [--limit 20]
 *   node scripts/program.mjs check
 *   node scripts/program.mjs next
 * @invariants plan.json — статусы, log.jsonl — почему; руками JSON не правим.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkPlan } from './program-check.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const PLAN = join(ROOT, 'docs', 'program', 'plan.json')
const LOG = join(ROOT, 'docs', 'program', 'log.jsonl')
const STATUSES = new Set(['todo', 'doing', 'blocked', 'done', 'waived'])

function loadPlan() {
  return JSON.parse(readFileSync(PLAN, 'utf8'))
}

function findItem(plan, id) {
  for (const stage of plan.stages || []) {
    if (stage.id === id) return { kind: 'stage', stage }
    for (const item of stage.items || []) {
      if (item.id === id) return { kind: 'item', stage, item }
    }
  }
  return null
}

function openStage(stage) {
  return Boolean(stage) && stage.status !== 'done' && stage.status !== 'waived'
}

function openItem(item) {
  return Boolean(item) && item.status !== 'done' && item.status !== 'waived'
}

function formatLine(node) {
  return `${node.id} · ${node.title} · ${node.status} · ${node.gate}`
}

/**
 * Следующий пункт плана: сначала идущая работа (`doing`), затем этап из
 * `plan.next`, затем первый открытый пункт в порядке этапов. Раньше выбирался
 * первый `todo` по порядку, поэтому E3.1 перебивал активный E4.1.
 */
export function nextLine(plan) {
  const stages = Array.isArray(plan?.stages) ? plan.stages : []
  for (const stage of stages) {
    if (!openStage(stage)) continue
    for (const item of stage.items || []) {
      if (item.status === 'doing') return formatLine(item)
    }
  }
  const next = stages.find(stage => stage.id === plan?.next)
  if (openStage(next)) {
    for (const item of next.items || []) {
      if (openItem(item)) return formatLine(item)
    }
    return formatLine(next)
  }
  for (const stage of stages) {
    if (!openStage(stage)) continue
    for (const item of stage.items || []) {
      if (openItem(item)) return formatLine(item)
    }
    return formatLine(stage)
  }
  return ''
}

function writePlan(plan) {
  writeFileSync(PLAN, JSON.stringify(plan, null, 2) + '\n')
}

function appendLog(row) {
  mkdirSync(dirname(LOG), { recursive: true })
  appendFileSync(LOG, JSON.stringify(row) + '\n')
}

function parseArgs(argv) {
  const opts = { mode: argv[0] || 'help', id: '', status: '', note: '', evidence: [], limit: 20, root: ROOT }
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => argv[i + 1] || ''
    if (arg === '--note') { opts.note = value(); i += 1; continue }
    if (arg === '--evidence') { opts.evidence.push(value()); i += 1; continue }
    if (arg === '--limit') { opts.limit = Number(value()) || 20; i += 1; continue }
    if (arg === '--root') { opts.root = resolve(value()); i += 1; continue }
    if (arg === '--help' || arg === '-h') { opts.mode = 'help'; continue }
    if (arg.startsWith('--')) return { error: 'неизвестный флаг: ' + arg }
    if (!opts.id) { opts.id = arg; continue }
    if (!opts.status) { opts.status = arg; continue }
    return { error: 'лишний аргумент: ' + arg }
  }
  return opts
}

function help() {
  console.log([
    'использование: node scripts/program.mjs <команда>',
    '  set <id> <todo|doing|blocked|done|waived> [--note "…"] [--evidence путь ...]',
    '  log [--limit N]',
    '  check',
    '  next',
  ].join('\n'))
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.error) {
    console.error(opts.error)
    return 2
  }
  if (opts.mode === 'help') {
    help()
    return 0
  }
  if (opts.mode === 'check') {
    const result = checkPlan(loadPlan(), { root: opts.root })
    for (const warning of result.warnings) console.log('предупреждение: ' + warning)
    for (const error of result.errors) console.error('ошибка: ' + error)
    if (!result.errors.length) console.log('карта программы: чисто')
    return result.errors.length ? 1 : 0
  }
  if (opts.mode === 'log') {
    if (!existsSync(LOG)) {
      console.log('журнал пуст')
      return 0
    }
    const rows = readFileSync(LOG, 'utf8').split('\n').filter(Boolean).slice(-opts.limit)
    for (const line of rows) {
      try {
        const row = JSON.parse(line)
        console.log(`${row.ts || '—'} · ${row.item || '—'} · ${row.from || '—'} → ${row.to || '—'}${row.note ? ' · ' + row.note : ''}`)
      } catch {
        console.log('битая строка журнала')
      }
    }
    return 0
  }
  if (opts.mode === 'next') {
    console.log(nextLine(loadPlan()) || 'все пункты закрыты')
    return 0
  }
  if (opts.mode === 'set') {
    if (!opts.id || !opts.status) {
      console.error('set: нужны id и статус')
      return 2
    }
    if (!STATUSES.has(opts.status)) {
      console.error('set: неизвестный статус ' + opts.status)
      return 2
    }
    const plan = loadPlan()
    const found = findItem(plan, opts.id)
    if (!found) {
      console.error('set: нет пункта ' + opts.id)
      return 1
    }
    const target = found.kind === 'stage' ? found.stage : found.item
    if (opts.status === 'waived' && !String(opts.note).toLowerCase().includes('владелец')) {
      console.error('set: waived — решение владельца; укажи это в --note')
      return 2
    }
    if (opts.evidence.length) target.evidence = opts.evidence
    if (opts.status === 'done' && (!Array.isArray(target.evidence) || !target.evidence.length)) {
      console.error('set: done без --evidence запрещён')
      return 2
    }
    const from = target.status
    target.status = opts.status
    target.updated = new Date().toISOString()
    plan.updated = new Date().toISOString()
    writePlan(plan)
    appendLog({
      ts: plan.updated,
      session: process.env.DSH_SESSION_ID || 'pid-' + process.pid,
      item: opts.id,
      from,
      to: opts.status,
      note: opts.note || '',
      evidence: target.evidence || [],
    })
    console.log(`план: ${opts.id} ${from} → ${opts.status}`)
    return 0
  }
  console.error('неизвестная команда: ' + opts.mode)
  help()
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
