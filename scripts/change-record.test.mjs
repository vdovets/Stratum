import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord, projectRecord } from './change-record.mjs'

function record(overrides = {}) {
  return { id: '2026-12-14-x', date: '2026-12-14', session: 's', branch: 'b', summary: 'x', status: 'doing', guards: {}, evidence: [], open: [], ...overrides }
}

test('valid record passes', () => assert.deepEqual(validateRecord(record()), []))
test('missing/unknown fields are rejected', () => {
  const r = record(); delete r.summary; r.status = 'wat'
  const errors = validateRecord(r)
  assert.ok(errors.includes('missing summary')); assert.ok(errors.includes('bad status'))
})
test('evidence must exist relative to root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'change-record-'))
  try {
    const errors = validateRecord(record({ evidence: ['missing.md'] }), dir)
    assert.ok(errors.some((e) => e.startsWith('missing evidence')))
    writeFileSync(join(dir, 'present.md'), 'ok')
    assert.deepEqual(validateRecord(record({ evidence: ['present.md'] }), dir), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('projectRecord: детерминированные проекции одного record', () => {
  const r = record({ id: '2026-12-22-x', pr: 1185, commit: 'c780dc69', evidence: ['present.md'] })
  const p = projectRecord(r)
  assert.match(p.card, /id: 2026-12-22-x/)
  assert.match(p.card, /pr: #1185/)
  assert.equal(p.plan.status, 'doing')
  assert.equal(p.plan.pr, 1185)
  assert.deepEqual(p.map.evidence, ['present.md'])
  assert.match(p.portal, /2026-12-14 — x \(PR #1185\)/)
  assert.deepEqual(projectRecord(r), p)
})
