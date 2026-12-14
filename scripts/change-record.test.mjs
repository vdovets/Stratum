import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from './change-record.mjs'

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
