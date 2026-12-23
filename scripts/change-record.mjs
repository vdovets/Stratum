#!/usr/bin/env node
/**
 * Canonical change record: one JSON file per change in docs/changes/.
 * A record is the source; projections into the session card, program plan,
 * architecture map and portal are generated/checked by --sync/--check.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REQUIRED = ['id', 'date', 'session', 'branch', 'summary', 'status', 'guards', 'evidence', 'open']
const STATUS = new Set(['doing', 'done', 'blocked'])

export const PLAN_PATH = 'docs/program/plan.json'
export const MAP_PATH = 'docs/architecture-map.md'
export const PORTAL_PATH = 'docs/portal/plugins.md'
export const CARDS_DIR = 'docs/sessions'
export const START = '<!-- change-records:start -->'
export const END = '<!-- change-records:end -->'

export function validateRecord(record, root = ROOT) {
  const errors = []
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['record must be an object']
  for (const key of REQUIRED) if (record[key] === undefined) errors.push(`missing ${key}`)
  if (record.id !== undefined && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]+$/.test(record.id)) errors.push('id must be YYYY-MM-DD-slug')
  if (record.status !== undefined && !STATUS.has(record.status)) errors.push('bad status')
  if (record.guards !== undefined && (typeof record.guards !== 'object' || Array.isArray(record.guards))) errors.push('guards must be an object')
  if (record.evidence !== undefined && !Array.isArray(record.evidence)) errors.push('evidence must be array')
  else if (Array.isArray(record.evidence)) for (const file of record.evidence) if (!existsSync(join(root, file))) errors.push(`missing evidence ${file}`)
  if (record.open !== undefined && !Array.isArray(record.open)) errors.push('open must be array')
  return errors
}

/** Детерминированные проекции одной записи для карточки/плана/карты/портала. */
export function projectRecord(record) {
  const pr = record.pr === undefined || record.pr === null ? '' : `#${record.pr}`
  return {
    card: [
      '## Change record',
      `- id: ${record.id} · branch: ${record.branch} · pr: ${pr || '—'} · status: ${record.status} — ${record.summary}`,
    ].join('\n'),
    plan: {
      id: record.id,
      date: record.date,
      status: record.status,
      summary: record.summary,
      pr: record.pr ?? null,
      commit: record.commit ?? null,
    },
    map: {
      id: record.id,
      branch: record.branch,
      pr: record.pr ?? null,
      evidence: [...(record.evidence ?? [])],
    },
    portal: `- ${record.date} — ${record.summary}${pr ? ` (PR ${pr})` : ''}${record.commit ? ` · \`${record.commit}\`` : ''}`,
  }
}

export function listRecords(dir = join(ROOT, 'docs/changes')) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
}

function readAll(root = ROOT) {
  const dir = join(root, 'docs/changes')
  const records = []
  const errors = []
  for (const file of listRecords(dir)) {
    let record
    try { record = JSON.parse(readFileSync(join(dir, file), 'utf8')) } catch { errors.push(`${file}: bad JSON`); continue }
    for (const error of validateRecord(record, root)) errors.push(`${file}: ${error}`)
    if (record.id && file !== `${record.id}.json`) errors.push(`${file}: id не совпадает с именем (${record.id})`)
    records.push(record)
  }
  records.sort((a, b) => String(a.id).localeCompare(String(b.id)))
  return { records, errors }
}

export function mapBlock(records) {
  return records.map((record) => {
    const pr = record.pr === undefined || record.pr === null ? 'PR —' : `PR #${record.pr}`
    const evidence = Array.isArray(record.evidence) && record.evidence.length ? record.evidence.join(', ') : 'evidence —'
    return `- ${record.id} · ${record.branch} · ${pr} · ${evidence}`
  }).join('\n')
}

export function portalBlock(records) {
  return records.map((record) => projectRecord(record).portal).join('\n')
}

function currentBlock(text, file) {
  const a = text.indexOf(START)
  const b = text.indexOf(END)
  if (a < 0 || b < 0 || b < a) return { error: `${file}: нет маркеров ${START} … ${END}` }
  return { body: text.slice(a + START.length, b).replace(/^\n+|\n+$/g, '') }
}

function setBlock(text, body) {
  const a = text.indexOf(START)
  const b = text.indexOf(END)
  if (a < 0 || b < 0 || b < a) return null
  return text.slice(0, a + START.length) + '\n' + body + '\n' + text.slice(b)
}

function upsertCard(text, block) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blockLines = block.split('\n')
  const start = lines.findIndex((line) => line.trim() === '## Change record')
  if (start >= 0) {
    let end = start + 1
    while (end < lines.length && lines[end].startsWith('- ')) end += 1
    lines.splice(start, end - start, ...blockLines)
    return lines.join('\n')
  }
  let at = lines.findIndex((line) => /^##\s+(Дифф|Долги)\b/.test(line))
  if (at < 0) at = lines.findIndex((line) => /^Простыми словами:/i.test(line))
  if (at < 0) at = lines.length
  const out = lines.slice(0, at)
  if (out.length && out[out.length - 1].trim() !== '') out.push('')
  out.push(...blockLines, '')
  out.push(...lines.slice(at))
  return out.join('\n')
}

/** Сверка канонических записей с проекциями в карточке/плане/карте/портале. */
export function checkProjections(root = ROOT) {
  const { records, errors } = readAll(root)
  try {
    const plan = JSON.parse(readFileSync(join(root, PLAN_PATH), 'utf8'))
    const expected = records.map((record) => projectRecord(record).plan)
    if (JSON.stringify(plan.changes) !== JSON.stringify(expected)) {
      errors.push(`${PLAN_PATH}: changes расходятся с docs/changes (запустите --sync)`)
    }
  } catch {
    errors.push(`${PLAN_PATH}: не читается или битый JSON`)
  }
  for (const [rel, expected] of [[MAP_PATH, mapBlock(records)], [PORTAL_PATH, portalBlock(records)]]) {
    try {
      const text = readFileSync(join(root, rel), 'utf8')
      const cur = currentBlock(text, rel)
      if (cur.error) errors.push(cur.error)
      else if (cur.body !== expected) errors.push(`${rel}: блок change-records расходится (запустите --sync)`)
    } catch {
      errors.push(`${rel}: не читается`)
    }
  }
  for (const record of records) {
    const rel = `${CARDS_DIR}/${record.id}.md`
    try {
      const card = readFileSync(join(root, rel), 'utf8')
      if (!card.includes(projectRecord(record).card)) errors.push(`${rel}: нет актуальной проекции change record (запустите --sync)`)
    } catch {
      errors.push(`${rel}: карточка не найдена`)
    }
  }
  return { ok: errors.length === 0, errors, records: records.length }
}

/** Пересобрать проекции из канонических записей (без ручного дубля). */
export function syncProjections(root = ROOT) {
  const { records, errors } = readAll(root)
  if (errors.length) return { ok: false, errors, records: records.length }
  try {
    const planFile = join(root, PLAN_PATH)
    const plan = JSON.parse(readFileSync(planFile, 'utf8'))
    plan.changes = records.map((record) => projectRecord(record).plan)
    writeFileSync(planFile, JSON.stringify(plan, null, 2) + '\n')
  } catch {
    errors.push(`${PLAN_PATH}: не читается или битый JSON`)
  }
  for (const [rel, expected] of [[MAP_PATH, mapBlock(records)], [PORTAL_PATH, portalBlock(records)]]) {
    try {
      const file = join(root, rel)
      const text = readFileSync(file, 'utf8')
      const next = setBlock(text, expected)
      if (next === null) errors.push(`${rel}: нет маркеров ${START} … ${END}`)
      else if (next !== text) writeFileSync(file, next)
    } catch {
      errors.push(`${rel}: не читается`)
    }
  }
  for (const record of records) {
    const rel = `${CARDS_DIR}/${record.id}.md`
    const file = join(root, rel)
    if (!existsSync(file)) { errors.push(`${rel}: карточка не найдена`); continue }
    const text = readFileSync(file, 'utf8')
    const next = upsertCard(text, projectRecord(record).card)
    if (next !== text) writeFileSync(file, next)
  }
  return { ok: errors.length === 0, errors, records: records.length }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--check')) {
    const r = checkProjections()
    if (!r.ok) { console.error(r.errors.join('\n')); process.exit(1) }
    console.log('change records ok: ' + r.records + ' (проекции синхронны)')
    process.exit(0)
  }
  if (args.includes('--sync')) {
    const r = syncProjections()
    if (!r.ok) { console.error(r.errors.join('\n')); process.exit(1) }
    console.log('change records synced: ' + r.records)
    process.exit(0)
  }
  const project = args[0] === '--project'
  const file = project ? args[1] : args[0]
  if (!file) { console.error('usage: node scripts/change-record.mjs [--project] <record.json> | --check | --sync'); process.exit(2) }
  const path = resolve(file)
  const record = JSON.parse(readFileSync(path, 'utf8'))
  const errors = validateRecord(record)
  const duplicate = listRecords().filter((f) => f === `${record.id}.json`).length > 1
  if (duplicate) errors.push('duplicate record id')
  if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
  console.log(project ? JSON.stringify(projectRecord(record), null, 2) : 'change record ok: ' + record.id + ' (' + record.status + ')')
}
