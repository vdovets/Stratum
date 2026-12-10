#!/usr/bin/env node
/**
 * @file scripts/dsh-rotate-browser-session.mjs
 * @role Ротация секрета подписи браузерного cookie `dsh`: удаление записи
 *       `client-connection/browser-session` из `.credentials.yaml` профиля.
 *       После этого DSH при старте создаёт новый секрет, а все выданные ранее
 *       cookie (вкладки, PWA) становятся недействительными.
 * @exports planRotation, applyRotation, CREDENTIALS_KEY
 *
 * Зачем: cookie подписан долговременным секретом и живёт 30 дней. Если значение
 * утекло (чат, журнал сессии, git) — единственный способ его отозвать это смена
 * секрета: после неё старые подписи не проверяются.
 *
 * Ничего не печатает из файла: только имена ключей, номера строк и счётчики.
 *
 * Использование:
 *   node scripts/dsh-rotate-browser-session.mjs           # план, без правок
 *   node scripts/dsh-rotate-browser-session.mjs --apply   # бэкап + удаление записи
 *
 * После `--apply` нужен рестарт DSH: до него старый секрет живёт в памяти.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const YAML = require('/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/yaml')

/** Имя записи в `records` — секрет подписи браузерного cookie. */
export const CREDENTIALS_KEY = 'client-connection/browser-session'

/** Путь файла: DSH_HOME или ~/.dsh. */
export function credentialsPath(home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')) {
  return path.join(home, '.credentials.yaml')
}

/**
 * Найти блок записи: строка ключа и все её потомки по отступу.
 * @param {string[]} lines - файл построчно
 * @param {string} key - имя записи
 * @returns {{start:number, end:number, indent:number}|undefined} полуинтервал [start, end)
 */
export function findRecordBlock(lines, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const keyLine = new RegExp(`^(\\s+)${escaped}:\\s*$`)
  const start = lines.findIndex(line => keyLine.test(line))
  if (start < 0) return undefined
  const indent = lines[start].match(keyLine)[1].length
  let end = start + 1
  while (end < lines.length) {
    const line = lines[end]
    if (line.trim() === '') { end += 1; continue }
    const lineIndent = line.match(/^\s*/)[0].length
    if (lineIndent <= indent) break
    end += 1
  }
  return { start, end, indent }
}

/**
 * План ротации: что удалим и что останется.
 * @param {string} text - содержимое `.credentials.yaml`
 * @returns {{block: {start:number,end:number,indent:number}|undefined, recordsBefore: string[], recordsAfter: string[]}}
 */
export function planRotation(text) {
  const lines = text.split('\n')
  const before = readRecordNames(text)
  const block = findRecordBlock(lines, CREDENTIALS_KEY)
  if (block === undefined) return { block: undefined, recordsBefore: before, recordsAfter: before }
  const kept = [...lines.slice(0, block.start), ...lines.slice(block.end)]
  return { block, recordsBefore: before, recordsAfter: readRecordNames(kept.join('\n')) }
}

/** Имена записей верхнего уровня `records` (значения не читаются наружу). */
function readRecordNames(text) {
  const parsed = YAML.parse(text)
  return Object.keys(parsed?.records ?? {})
}

/**
 * Применить ротацию: бэкап, удаление записи, проверка разбора YAML.
 * @param {string} file - путь к `.credentials.yaml`
 * @returns {{applied: boolean, backup: string, recordsBefore: string[], recordsAfter: string[]}}
 */
export function applyRotation(file) {
  const text = fs.readFileSync(file, 'utf8')
  const plan = planRotation(text)
  if (plan.block === undefined) return { applied: false, backup: '', ...plan }
  const backup = `${file}.bak-${new Date().toISOString().slice(0, 10)}-before-cookie-rotation`
  fs.copyFileSync(file, backup)
  fs.chmodSync(backup, 0o600)
  const lines = text.split('\n')
  const kept = [...lines.slice(0, plan.block.start), ...lines.slice(plan.block.end)]
  const next = kept.join('\n')
  // Проверка до записи: YAML разбирается, запись исчезла, остальные на месте.
  const parsed = YAML.parse(next)
  if (parsed === null || typeof parsed !== 'object') throw new Error('после правки файл не разбирается')
  const after = Object.keys(parsed.records ?? {})
  if (after.includes(CREDENTIALS_KEY)) throw new Error('запись не удалилась')
  for (const name of plan.recordsBefore) {
    if (name !== CREDENTIALS_KEY && !after.includes(name)) throw new Error(`пропала запись ${name}`)
  }
  fs.writeFileSync(file, next, { mode: 0o600 })
  return { applied: true, backup, recordsBefore: plan.recordsBefore, recordsAfter: after }
}

function main(argv) {
  const apply = argv.includes('--apply')
  const file = credentialsPath()
  if (!fs.existsSync(file)) {
    console.error(`нет файла ${file}`)
    return 2
  }
  const text = fs.readFileSync(file, 'utf8')
  const plan = planRotation(text)
  if (plan.block === undefined) {
    console.log(`записи ${CREDENTIALS_KEY} нет — ротировать нечего`)
    return 0
  }
  console.log(`файл: ${file}`)
  console.log(`запись: ${CREDENTIALS_KEY}, строки ${plan.block.start + 1}–${plan.block.end}`)
  console.log(`записей до: ${plan.recordsBefore.length} (${plan.recordsBefore.filter(n => n !== CREDENTIALS_KEY).join(', ')})`)
  if (!apply) {
    console.log('план: удалить запись и перезапустить DSH (--apply для записи файла)')
    return 0
  }
  const result = applyRotation(file)
  console.log(`бэкап: ${result.backup}`)
  console.log(`записей после: ${result.recordsAfter.length}`)
  console.log('дальше: перезапустить DSH — новый секрет создастся при старте, старые cookie перестанут работать')
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv.slice(2))
