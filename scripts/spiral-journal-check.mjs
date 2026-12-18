#!/usr/bin/env node
/**
 * @file scripts/spiral-journal-check.mjs
 * @role Журнал инцидентов как данные: `status` обязателен и из списка, `id` по
 *       шаблону `S-YYYY-MM-DD-NNNN`, `repeat_of` — либо null, либо существующий
 *       id, `severity` из P1/P2/P3, `class` непустой.
 *
 * Зачем: из `2026-12.jsonl` считаются метрики круга («повторов 39, 43 %»), но
 * 10 записей были без `status`, а часть стояла `new` при влитом лечении — цифры
 * считались по грязным данным (находка Методиста 14.12).
 *
 * @usage node scripts/spiral-journal-check.mjs [--check] [--json] [--file docs/spiral/incidents/2026-12.jsonl]
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const STATUSES = ['new', 'fixed', 'accepted', 'moved']
export const SEVERITIES = ['P1', 'P2', 'P3']
const ID_RE = /^S-\d{4}-\d{2}-\d{4}$/

/** Разобрать журнал в массив объектов; битая строка — ошибка с номером строки. */
export function parseJournal(text) {
  const lines = String(text || '').split('\n').filter((line) => line.trim())
  const entries = []
  const errors = []
  lines.forEach((line, index) => {
    try {
      const parsed = JSON.parse(line)
      if (!parsed || typeof parsed !== 'object') throw new Error('не объект')
      entries.push(parsed)
    } catch (error) {
      errors.push(`строка ${index + 1}: не JSON (${error.message})`)
    }
  })
  return { entries, errors }
}

/**
 * Проверка записей.
 * @returns {{errors: string[], warnings: string[], counts: {total: number, byStatus: object}}}
 */
export function checkJournal(entries = [], { root = '' } = {}) {
  const errors = []
  const warnings = []
  const ids = new Set(entries.map((entry) => entry.id).filter(Boolean))
  const byStatus = {}
  for (const entry of entries) {
    const id = entry.id || '(без id)'
    if (!ID_RE.test(String(entry.id || ''))) errors.push(`${id}: id не по шаблону S-YYYY-MM-DD-NNNN`)
    if (!entry.status) errors.push(`${id}: нет поля status — метрики круга считаются по грязным данным`)
    else if (!STATUSES.includes(entry.status)) errors.push(`${id}: status «${entry.status}» не из списка (${STATUSES.join(', ')})`)
    else byStatus[entry.status] = (byStatus[entry.status] || 0) + 1
    if (!SEVERITIES.includes(entry.severity)) errors.push(`${id}: severity «${entry.severity || ''}» не из P1/P2/P3`)
    if (!String(entry.class || '').trim()) errors.push(`${id}: пустой class`)
    if (!String(entry.title || '').trim()) warnings.push(`${id}: пустой title`)
    if (entry.repeat_of !== undefined && entry.repeat_of !== null) {
      if (!ID_RE.test(String(entry.repeat_of))) errors.push(`${id}: repeat_of «${entry.repeat_of}» не по шаблону`)
      else if (!ids.has(entry.repeat_of)) errors.push(`${id}: repeat_of ссылается на несуществующую запись ${entry.repeat_of}`)
      else if (entry.repeat_of === entry.id) errors.push(`${id}: repeat_of указывает на себя`)
    } else if (!('repeat_of' in entry)) {
      warnings.push(`${id}: поля repeat_of нет — цепочку повторов не посчитать`)
    }
    if ('facts' in entry && entry.facts !== null && entry.facts !== undefined) {
      const facts = String(entry.facts || '').trim()
      if (!facts) errors.push(`${id}: facts пустой — укажите путь к замороженному снимку`)
      else if (root && !existsSync(join(root, facts))) errors.push(`${id}: facts — файл снимка не найден: ${facts}`)
    }
  }
  return { errors, warnings, counts: { total: entries.length, byStatus } }
}

function main(argv = process.argv.slice(2)) {
  const file = resolve(process.cwd(), (() => {
    const i = argv.indexOf('--file')
    return i >= 0 && argv[i + 1] ? argv[i + 1] : 'docs/spiral/incidents/2026-12.jsonl'
  })())
  if (!existsSync(file)) {
    console.error('журнал не найден: ' + file)
    return 2
  }
  const { entries, errors: parseErrors } = parseJournal(readFileSync(file, 'utf8'))
  const { errors, warnings, counts } = checkJournal(entries, { root: process.cwd() })
  const all = [...parseErrors, ...errors]
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ file, counts, errors: all, warnings }, null, 2))
  } else {
    console.log(`журнал: ${counts.total} записей · ` + STATUSES.map((s) => `${s} ${counts.byStatus[s] || 0}`).join(' · '))
    for (const problem of all) console.error('ошибка: ' + problem)
    for (const note of warnings.slice(0, 10)) console.log('замечание: ' + note)
    if (warnings.length > 10) console.log(`… замечаний всего ${warnings.length}`)
  }
  if (!argv.includes('--check')) return 0
  return all.length ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main())
