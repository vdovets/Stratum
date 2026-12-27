#!/usr/bin/env node
/**
 * @file scripts/program-check.mjs
 * @role Проверка карты программы: схема plan.json, ссылки-доказательства,
 *       done без доказательства, расхождение log и плана, свежесть.
 * @usage node scripts/program-check.mjs [--root путь] [--quiet] [--json]
 * @exports checkPlan, main
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = resolve(HERE, '..')
const STATUSES = new Set(['todo', 'doing', 'blocked', 'done', 'waived'])
const DECISION_STATUSES = new Set(['accepted', 'proposed', 'rejected'])

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readLog(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line, index) => {
    try {
      return JSON.parse(line)
    } catch {
      throw new Error(`log.jsonl: строка ${index + 1} — не JSON`)
    }
  })
}

/**
 * @param {object} plan — разобранный plan.json
 * @param {object} [options]
 * @param {string} [options.root] — корень репозитория (для проверки путей)
 * @param {string} [options.logPath]
 * @param {Date} [options.now]
 * @returns {{errors:string[], warnings:string[]}}
 */
export function checkPlan(plan, { root = DEFAULT_ROOT, logPath = join(root, 'docs', 'program', 'log.jsonl'), now = new Date() } = {}) {
  const errors = []
  const warnings = []
  if (!plan || typeof plan !== 'object') return { errors: ['plan.json: не объект'], warnings }
  if (plan.schema_version !== 1) errors.push('plan.json: schema_version должен быть 1')
  if (!Array.isArray(plan.stages) || !plan.stages.length) errors.push('plan.json: stages — непустой массив')
  if (!Array.isArray(plan.contours)) errors.push('plan.json: contours — массив')

  const ids = new Set()
  const statusById = new Map()
  const itemIds = new Set()
  for (const stage of plan.stages || []) {
    if (!stage.id || !stage.title) errors.push('plan.json: у этапа нет id/title')
    if (!STATUSES.has(stage.status)) errors.push(`plan.json: ${stage.id}: статус ${stage.status} неизвестен`)
    if (!stage.gate) errors.push(`plan.json: ${stage.id}: нет gate`)
    if (ids.has(stage.id)) errors.push(`plan.json: повтор id ${stage.id}`)
    ids.add(stage.id)
    statusById.set(stage.id, stage.status)
    for (const key of ['summary', 'why']) {
      if (!stage[key]) warnings.push(`plan.json: ${stage.id}: нет ${key}`)
    }
    for (const item of stage.items || []) {
      if (!item.id || !item.title) errors.push(`plan.json: ${stage.id}: у пункта нет id/title`)
      if (!STATUSES.has(item.status)) errors.push(`plan.json: ${item.id}: статус ${item.status} неизвестен`)
      if (itemIds.has(item.id) || ids.has(item.id)) errors.push(`plan.json: повтор id ${item.id}`)
      itemIds.add(item.id)
      ids.add(item.id)
      statusById.set(item.id, item.status)
      if (!item.gate) errors.push(`plan.json: ${item.id}: нет gate`)
      for (const key of ['summary', 'why', 'flow']) {
        if (!item[key]) warnings.push(`plan.json: ${item.id}: нет ${key}`)
      }
      if (item.status === 'done') {
        if (!Array.isArray(item.evidence) || !item.evidence.length) {
          errors.push(`plan.json: ${item.id}: done без evidence`)
        } else {
          for (const proof of item.evidence) {
            if (/^https?:/.test(String(proof))) continue
            if (!existsSync(join(root, String(proof)))) errors.push(`plan.json: ${item.id}: нет доказательства ${proof}`)
          }
        }
      }
    }
    const items = stage.items || []
    if (items.length && items.every((item) => item.status === 'done' || item.status === 'waived') && (stage.status === 'todo' || stage.status === 'doing')) {
      errors.push(`plan.json: ${stage.id}: все пункты done/waived, а этап ${stage.status} — обновите статус этапа`)
    }
  }

  for (const contour of plan.contours || []) {
    if (!contour.id || !contour.title) errors.push('plan.json: у контура нет id/title')
    if (!STATUSES.has(contour.status)) errors.push(`plan.json: ${contour.id}: статус ${contour.status} неизвестен`)
  }

  for (const decision of plan.decisions || []) {
    if (!decision.id || !decision.text) errors.push('plan.json: у решения нет id/text')
    if (decision.status && !DECISION_STATUSES.has(decision.status)) {
      errors.push(`plan.json: ${decision.id}: статус решения ${decision.status} неизвестен`)
    }
  }

  let log = []
  try {
    log = readLog(logPath)
  } catch (error) {
    errors.push(error.message)
  }
  for (const row of log) {
    if (!row.item || !ids.has(row.item)) errors.push(`log.jsonl: неизвестный пункт ${row.item}`)
    if (row.to && !STATUSES.has(row.to)) errors.push(`log.jsonl: неизвестный статус ${row.to}`)
    if (!row.ts) warnings.push('log.jsonl: строка без ts')
  }
  const last = new Map()
  for (const row of log) if (row.item && row.to) last.set(row.item, row)
  for (const [id, status] of statusById) {
    const row = last.get(id)
    if (row && row.to !== status) errors.push(`log.jsonl: ${id}: последний переход ${row.to}, в плане ${status}`)
  }

  const updated = Date.parse(plan.updated || '')
  if (!Number.isFinite(updated)) {
    errors.push('plan.json: updated — не ISO-дата')
  } else if (now.getTime() - updated > 7 * 24 * 60 * 60 * 1000) {
    warnings.push('plan.json: updated старше 7 дней — карта устарела')
  }

  return { errors, warnings }
}

function main() {
  const argv = process.argv.slice(2)
  let root = DEFAULT_ROOT
  let quiet = false
  let json = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') { root = resolve(argv[i + 1] || ''); i += 1; continue }
    if (arg === '--quiet') { quiet = true; continue }
    if (arg === '--json') { json = true; continue }
    if (arg === '--help' || arg === '-h') {
      console.log('использование: node scripts/program-check.mjs [--root путь] [--quiet] [--json]')
      return 0
    }
    console.error('неизвестный аргумент: ' + arg)
    return 2
  }
  const planPath = join(root, 'docs', 'program', 'plan.json')
  let plan
  try {
    plan = readJson(planPath)
  } catch (error) {
    console.error('plan.json: ' + error.message)
    return 1
  }
  const result = checkPlan(plan, { root, logPath: join(root, 'docs', 'program', 'log.jsonl') })
  if (json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    for (const warning of result.warnings) console.log('предупреждение: ' + warning)
    for (const error of result.errors) console.error('ошибка: ' + error)
    if (!quiet && !result.errors.length) console.log('карта программы: чисто')
  }
  return result.errors.length ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
