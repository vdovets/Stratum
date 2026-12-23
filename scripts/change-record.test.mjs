import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord, projectRecord, checkProjections, syncProjections, START, END } from './change-record.mjs'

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


test('--sync/--check: проекции в карточке, плане, карте и портале без дрейфа', () => {
  const root = mkdtempSync(join(tmpdir(), 'change-record-sync-'))
  try {
    mkdirSync(join(root, 'docs', 'changes'), { recursive: true })
    mkdirSync(join(root, 'docs', 'experiments'), { recursive: true })
    mkdirSync(join(root, 'docs', 'sessions'), { recursive: true })
    mkdirSync(join(root, 'docs', 'program'), { recursive: true })
    mkdirSync(join(root, 'docs', 'portal'), { recursive: true })
    writeFileSync(join(root, 'docs', 'experiments', 'x.md'), 'ok')
    const r = record({ id: '2026-12-23-test', date: '2026-12-23', evidence: ['docs/experiments/x.md'] })
    writeFileSync(join(root, 'docs/changes/2026-12-23-test.json'), JSON.stringify(r))
    writeFileSync(join(root, 'docs/program/plan.json'), JSON.stringify({ schema_version: 1, stages: [] }, null, 2) + '\n')
    writeFileSync(join(root, 'docs/architecture-map.md'), '# Карта\n\n' + START + '\n' + END + '\n')
    writeFileSync(join(root, 'docs/portal/plugins.md'), '# Плагины\n\n' + START + '\n' + END + '\n')
    writeFileSync(join(root, 'docs/sessions/2026-12-23-test.md'), '---\ntopic: t\n---\n# t\n## Долги\n- нет\n## Дифф\nx\n')
    const synced = syncProjections(root)
    assert.equal(synced.ok, true); assert.equal(synced.records, 1)
    assert.deepEqual(checkProjections(root).errors, [])
    assert.ok(readFileSync(join(root, 'docs/sessions/2026-12-23-test.md'), 'utf8').includes('## Change record'))
    assert.ok(readFileSync(join(root, 'docs/architecture-map.md'), 'utf8').includes('2026-12-23-test'))
    assert.ok(readFileSync(join(root, 'docs/portal/plugins.md'), 'utf8').includes('2026-12-23 — x'))
    assert.equal(JSON.parse(readFileSync(join(root, 'docs/program/plan.json'), 'utf8')).changes.length, 1)
    const planPath = join(root, 'docs/program/plan.json')
    const broken = JSON.parse(readFileSync(planPath, 'utf8')); broken.changes[0].status = 'blocked'
    writeFileSync(planPath, JSON.stringify(broken))
    assert.ok(checkProjections(root).errors.some((e) => e.includes('plan.json')))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
