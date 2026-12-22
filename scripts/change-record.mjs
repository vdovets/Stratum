#!/usr/bin/env node
/**
 * Canonical change record: one JSON file per change in docs/changes/.
 * This validator checks the record itself; card/plan/map/portal projections
 * are a separate, still-open step (projection drift cannot be checked yet).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REQUIRED = ['id', 'date', 'session', 'branch', 'summary', 'status', 'guards', 'evidence', 'open']
const STATUS = new Set(['doing', 'done', 'blocked'])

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
      `- id: ${record.id}`,
      `- branch: ${record.branch}`,
      `- pr: ${pr || '—'}`,
      `- status: ${record.status}`,
      `- summary: ${record.summary}`,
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const project = process.argv[2] === '--project'
  const file = project ? process.argv[3] : process.argv[2]
  if (!file) { console.error('usage: node scripts/change-record.mjs [--project] <record.json>'); process.exit(2) }
  const path = resolve(file)
  const record = JSON.parse(readFileSync(path, 'utf8'))
  const errors = validateRecord(record)
  const duplicate = listRecords().filter((f) => f === `${record.id}.json`).length > 1
  if (duplicate) errors.push('duplicate record id')
  if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
  console.log(project ? JSON.stringify(projectRecord(record), null, 2) : 'change record ok: ' + record.id + ' (' + record.status + ')')
}
