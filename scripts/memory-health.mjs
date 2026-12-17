#!/usr/bin/env node
/**
 * @file scripts/memory-health.mjs
 * @role История здоровья памяти Spiral UI: снимает read-only снимок всех слоёв
 *       и пишет компактный срез в var/state/memory-health.json (последние 30 замеров).
 * @exports historyEntry, readHistory, recordHistory, main
 *
 * Использование:
 *   node scripts/memory-health.mjs --record
 *   node scripts/memory-health.mjs --check
 *
 * Пишутся только счётчики и статусы; текст документов и разговоров не попадает.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { memorySnapshot } from '../infra/spiral-home/memory.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const DEFAULT_FILE = join(ROOT, 'var', 'state', 'memory-health.json')
const KEEP = 30

function shareOf(type) {
  const list = (type.rings || []).map((ring) => Number(ring.share)).filter(Number.isFinite)
  if (!list.length) return null
  return Math.max(0, Math.min(1, list.reduce((sum, item) => sum + item, 0) / list.length))
}

function statNumber(type, label) {
  const value = (type.stats || []).find((item) => item.label === label)?.value
  const match = /^(\d+)/.exec(String(value || ''))
  return match ? Number(match[1]) : null
}

/** Компактный срез одного снимка: только статусы, доли и дрейф. */
export function historyEntry(snapshot) {
  const types = {}
  for (const type of snapshot.types || []) {
    const drift = type.id === 'vector'
      ? statNumber(type, 'Дрейф')
      : type.id === 'local'
        ? (type.counts?.drift ?? statNumber(type, 'Дрейф'))
        : type.id === 'map' ? statNumber(type, 'Расхождений') : null
    types[type.id] = { status: type.status, share: shareOf(type), drift }
  }
  return {
    at: snapshot.generatedAt,
    score: snapshot.health?.score ?? null,
    level: snapshot.health?.level || '',
    types,
  }
}

export function readHistory(file = DEFAULT_FILE) {
  if (!existsSync(file)) return []
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(data?.runs) ? data.runs : []
  } catch {
    return []
  }
}

export function recordHistory({ root = ROOT, file = DEFAULT_FILE, now = Date.now(), keep = KEEP } = {}) {
  const snapshot = memorySnapshot(root, now)
  const entry = historyEntry(snapshot)
  const runs = [...readHistory(file), entry].slice(-keep)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, `${JSON.stringify({ version: 1, runs }, null, 2)}\n`)
  renameSync(tmp, file)
  return { file, runs: runs.length, entry }
}

function parseArgs(argv) {
  const opts = { record: false, check: false, file: DEFAULT_FILE, root: ROOT, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--record') opts.record = true
    else if (arg === '--check') opts.check = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--file') opts.file = resolve(argv[++i] || '')
    else if (arg === '--root') opts.root = resolve(argv[++i] || '')
    else return { error: `неизвестный аргумент: ${arg}` }
  }
  if (opts.record && opts.check) return { error: 'выберите один режим: --record или --check' }
  if (!opts.record && !opts.check && !opts.help) return { error: 'нужен режим: --record или --check' }
  return opts
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.error) {
    console.error(opts.error)
    return 2
  }
  if (opts.help) {
    console.log('использование: node scripts/memory-health.mjs --record | --check [--file FILE] [--root DIR]')
    return 0
  }
  if (opts.check) {
    const runs = readHistory(opts.file)
    if (!existsSync(opts.file)) {
      console.log(`история памяти: файла ${opts.file} ещё нет — первый замер: --record`)
      return 0
    }
    if (!runs.length) {
      console.error(`история памяти: ${opts.file} без валидных замеров`)
      return 1
    }
    const last = runs[runs.length - 1]
    console.log(`история памяти: ${runs.length} замеров, последний ${last.at || '—'} (${last.score ?? '—'}%), файл ${opts.file}`)
    return 0
  }
  const result = recordHistory({ root: opts.root, file: opts.file })
  console.log(`история памяти: записан ${result.entry.at} (${result.entry.score ?? '—'}%), замеров ${result.runs}, файл ${result.file}`)
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = main()
}
