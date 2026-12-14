#!/usr/bin/env node
/**
 * @file scripts/memory-state.mjs
 * @role Состояние смыслового индекса из источника, а не из прозы: документы,
 *       фрагменты, размер, время сборки, свежесть. Пишет `var/state/memory.json`
 *       и сверяет, что индекс не отстал больше чем на сутки.
 * @usage node scripts/memory-state.mjs            # markdown-блок для документа
 *        node scripts/memory-state.mjs --json     # то же машиночитаемо
 *        node scripts/memory-state.mjs --write    # записать var/state/memory.json
 *        node scripts/memory-state.mjs --check    # код 1, если индекса нет или он старше 24 ч
 * @exports readIndex, describe, markdown, main, STALE_HOURS
 * @invariants Только читает индекс и пишет `var/state/memory.json` (в git не идёт).
 *
 * Зачем (решение 0023): «420 документов / 2413 фрагментов» в тексте устаревали
 * молча. Число, которое меняется, должно печататься командой, а документ —
 * говорить, где его взять. Хостовое состояние (таймер, контейнер) пишет `refresh.sh`.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Корень основного чекаута: .cache и var/ живут там, а сессии работают в деревьях. */
function mainRoot() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return dirname(common)
  } catch { return join(dirname(fileURLToPath(import.meta.url)), '..') }
}

const ROOT = mainRoot()
export const STALE_HOURS = 24

/** Состояние из `.cache/memory-index.json`; null — индекса нет. */
export function readIndex(root = ROOT) {
  const file = join(root, '.cache', 'memory-index.json')
  if (!existsSync(file)) return null
  let json
  try { json = JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
  const files = json.files && typeof json.files === 'object' ? Object.keys(json.files).length : 0
  const chunks = Object.values(json.files || {}).reduce((sum, item) => sum + (Array.isArray(item && item.chunks) ? item.chunks.length : 0), 0)
  const builtAt = json.builtAt || ''
  const ageHours = builtAt ? Math.max(0, (Date.now() - Date.parse(builtAt)) / 3600000) : null
  return {
    file,
    bytes: statSync(file).size,
    model: json.model || '',
    builtAt,
    ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
    files,
    chunks,
    version: json.version ?? null,
  }
}

/** Состояние, записанное таймером (`var/state/memory.json`); null — не писали. */
export function readRuntime(root = ROOT) {
  const file = join(root, 'var', 'state', 'memory.json')
  if (!existsSync(file)) return null
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

/** Одна строка для человека: чем живёт память прямо сейчас. */
export function describe(state, runtime = null) {
  if (!state) return 'индекс не собран: нет .cache/memory-index.json (сборка не проходила)'
  const parts = [
    `документов ${state.files}`,
    `фрагментов ${state.chunks}`,
    `размер ${(state.bytes / 1048576).toFixed(1)} МБ`,
    `собран ${state.builtAt || '—'}`,
    state.ageHours === null ? 'возраст неизвестен' : `возраст ${state.ageHours} ч`,
  ]
  if (runtime && runtime.code === 0) parts.push(`последний прогон таймера: код 0, ${runtime.durationSec || '?'} с`)
  return parts.join(' · ')
}

/** Markdown-блок для документа: числа идут от команды, а не от автора текста. */
export function markdown(state, runtime = null) {
  if (!state) return ['| Показатель | Значение |', '|---|---|', '| Индекс | не собран |'].join('\n')
  const rows = [
    ['Документов в индексе', String(state.files)],
    ['Фрагментов', String(state.chunks)],
    ['Размер индекса', `${(state.bytes / 1048576).toFixed(1)} МБ`],
    ['Собран', `${state.builtAt}${state.ageHours === null ? '' : ` (${state.ageHours} ч назад)`}`],
    ['Модель', state.model || '—'],
  ]
  if (runtime && runtime.code === 0) rows.push(['Последний прогон таймера', `код 0, ${runtime.durationSec || '?'} с, ${runtime.finishedAt || '—'}`])
  return ['| Показатель | Значение |', '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join('\n')
}

export function main(argv = process.argv.slice(2)) {
  const state = readIndex()
  const runtime = readRuntime()
  if (argv.includes('--write')) {
    const out = join(ROOT, 'var', 'state', 'memory.json')
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, JSON.stringify({
      source: 'memory-state',
      writtenAt: new Date().toISOString(),
      container: runtime && runtime.container ? runtime.container : null,
      lastBuild: runtime || null,
      index: state,
    }, null, 2) + '\n')
    console.log('записано: ' + out)
    return 0
  }
  if (argv.includes('--check')) {
    if (!state) { console.error('memory-state: индекса нет — сборка не проходила'); return 1 }
    if (state.ageHours !== null && state.ageHours > STALE_HOURS) {
      console.error(`memory-state: индекс старше ${STALE_HOURS} ч (${state.ageHours} ч) — сборка не догоняет docs/`)
      return 1
    }
    console.log('memory-state: ' + describe(state, runtime))
    return 0
  }
  console.log(argv.includes('--json') ? JSON.stringify({ index: state, runtime }, null, 2) : markdown(state, runtime))
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exit(main())
}
