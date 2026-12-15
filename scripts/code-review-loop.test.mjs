/**
 * @file scripts/code-review-loop.test.mjs
 * @role Tests for the code review registry loop: honest validation, zero-test guard,
 *       explicit --status for reviewer/polygon updates.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { changedModules, parseTestsSummary, reviewGate, runOne, validateRegistry } from './code-review-loop.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'code-review-loop.mjs')

function row(overrides = {}) {
  return {
    id: 'm',
    path: 'infra/m',
    test: 'true',
    tests: 'pass',
    testsStreak: 1,
    testsSummary: 'pass 1, fail 0',
    review: 'pending',
    reviewStreak: 0,
    polygon: 'pending',
    polygonStreak: 0,
    ...overrides,
  }
}

function registryWith(rowOverrides) {
  return { modules: [row(rowOverrides)] }
}

test('parseTestsSummary: pass/fail counts and empty summary', () => {
  assert.deepEqual(parseTestsSummary('pass 3, fail 0'), { pass: 3, fail: 0 })
  assert.deepEqual(parseTestsSummary('pass 1'), { pass: 1, fail: 0 })
  assert.deepEqual(parseTestsSummary('pass 1, fail 1'), { pass: 1, fail: 1 })
  assert.equal(parseTestsSummary(''), null)
  assert.equal(parseTestsSummary('pass 0, fail 0 — 0 tests'), null)
})

test('validateRegistry: valid registry including a single green run (◐)', () => {
  assert.equal(validateRegistry(registryWith()), true)
  assert.equal(validateRegistry({
    modules: [
      row({ id: 'ok', testsStreak: 2 }),
      row({ id: 'pending', tests: 'pending', testsStreak: 0, testsSummary: '' }),
      row({ id: 'review', review: 'findings', reviewNote: 'x', reviewStreak: 0 }),
    ],
  }), true)
})

test('validateRegistry: rejects false green, bad statuses, broken streaks and duplicates', () => {
  assert.throws(() => validateRegistry(registryWith({ testsStreak: 0 })), /pass without a green run/)
  assert.throws(() => validateRegistry(registryWith({ testsSummary: 'pass 0, fail 0' })), /empty or failed summary/)
  assert.throws(() => validateRegistry(registryWith({ testsSummary: 'pass 2, fail 1' })), /empty or failed summary/)
  assert.throws(() => validateRegistry(registryWith({ tests: 'green' })), /bad tests status/)
  assert.throws(() => validateRegistry(registryWith({ tests: 'fail', testsStreak: 2 })), /non-zero tests streak/)
  assert.throws(() => validateRegistry(registryWith({ review: 'pass', reviewStreak: 0 })), /review pass without a green run/)
  assert.throws(() => validateRegistry(registryWith({ review: 'findings', reviewStreak: 1 })), /non-zero review streak/)
  assert.throws(() => validateRegistry(registryWith({ polygon: 'pass', polygonStreak: 0 })), /polygon pass without a green run/)
  assert.throws(() => validateRegistry({ modules: [row(), row()] }), /duplicate module id/)
  assert.throws(() => validateRegistry({ modules: [] }), /empty registry/)
})

test('runOne: zero tests are a failure, not a green run', () => {
  const m = row({
    id: 'zero',
    test: `node -e "console.log('ℹ tests 0');console.log('ℹ pass 0');console.log('ℹ fail 0')"`,
    testsStreak: 3,
  })
  const result = runOne(m)
  assert.equal(m.tests, 'fail')
  assert.equal(m.testsStreak, 0)
  assert.match(m.testsSummary, /0 tests/)
  assert.equal(result.status, 'fail')
})

test('runOne: a real green run increments the streak', () => {
  const m = row({
    id: 'green',
    test: `node -e "console.log('ℹ tests 1');console.log('ℹ pass 1');console.log('ℹ fail 0')"`,
    testsStreak: 1,
  })
  const result = runOne(m)
  assert.equal(m.tests, 'pass')
  assert.equal(m.testsStreak, 2)
  assert.equal(result.status, 'pass')
  assert.equal(result.streak, 2)
})

test('CLI: --review and --polygon require an explicit --status', () => {
  const dir = mkdtempSync(join(tmpdir(), 'code-review-loop-'))
  try {
    mkdirSync(join(dir, 'docs', 'portal'), { recursive: true })
    const file = join(dir, 'docs', 'portal', 'code-review.json')
    writeFileSync(file, JSON.stringify(registryWith(), null, 2) + '\n')
    const before = readFileSync(file, 'utf8')

    for (const flag of ['--review', '--polygon']) {
      const res = spawnSync(process.execPath, [SCRIPT, flag, 'm'], { cwd: dir, encoding: 'utf8' })
      assert.notEqual(res.status, 0, `${flag} without --status must fail`)
      assert.match(res.stderr, /--status is required/)
      assert.equal(readFileSync(file, 'utf8'), before, 'registry must not change on refused update')
    }

    const review = spawnSync(process.execPath, [SCRIPT, '--review', 'm', '--status', 'pass'], { cwd: dir, encoding: 'utf8' })
    assert.equal(review.status, 0, review.stderr)
    const updated = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(updated.modules[0].review, 'pass')
    assert.equal(updated.modules[0].reviewStreak, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI: --check rejects a false green registry', () => {
  const dir = mkdtempSync(join(tmpdir(), 'code-review-loop-'))
  try {
    mkdirSync(join(dir, 'docs', 'portal'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'portal', 'code-review.json'), JSON.stringify(registryWith({ testsSummary: 'pass 0, fail 0' }), null, 2) + '\n')
    const res = spawnSync(process.execPath, [SCRIPT, '--check'], { cwd: dir, encoding: 'utf8' })
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /empty or failed summary/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reviewGate: changed modules need a reviewer run after tests', () => {
  const data = { modules: [
    row({ id: 'a', path: 'infra/a', testsAt: '2026-12-15T00:00:00.000Z', review: 'pending' }),
    row({ id: 'b', path: 'infra/b', testsAt: '2026-12-15T00:00:00.000Z', review: 'findings', reviewAt: '2026-12-15T00:01:00.000Z' }),
    row({ id: 'c', path: 'infra/c', testsAt: '2026-12-15T00:02:00.000Z', review: 'pass', reviewAt: '2026-12-15T00:01:00.000Z', reviewStreak: 1 }),
    row({ id: 'd', path: 'infra/d', testsAt: '2026-12-15T00:00:00.000Z', review: 'fail', reviewAt: '2026-12-15T00:01:00.000Z' }),
  ] }
  assert.deepEqual(changedModules(data, ['infra/a/x.js']).map((m) => m.id), ['a'])
  assert.match(reviewGate(data, ['infra/a/x.js']).join('\n'), /a: ревьюер не прогонялся/)
  assert.deepEqual(reviewGate(data, ['infra/b/x.js']), [])
  assert.match(reviewGate(data, ['infra/c/x.js']).join('\n'), /c: после прогона тестов/)
  assert.match(reviewGate(data, ['infra/d/x.js']).join('\n'), /d: ревьюер нашёл блокер/)
  assert.deepEqual(reviewGate(data, ['docs/x.md']), [])
})

test('CLI: --check --files refuses a changed module without reviewer run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'code-review-loop-'))
  try {
    mkdirSync(join(dir, 'docs', 'portal'), { recursive: true })
    const file = join(dir, 'docs', 'portal', 'code-review.json')
    writeFileSync(file, JSON.stringify(registryWith({ testsAt: '2026-12-15T00:00:00.000Z', review: 'pending' }), null, 2) + '\n')
    const bad = spawnSync(process.execPath, [SCRIPT, '--check', '--files', 'infra/m/x.js'], { cwd: dir, encoding: 'utf8' })
    assert.notEqual(bad.status, 0)
    assert.match(bad.stderr, /ревьюер не прогонялся/)
    writeFileSync(file, JSON.stringify(registryWith({ testsAt: '2026-12-15T00:00:00.000Z', review: 'findings', reviewAt: '2026-12-15T00:01:00.000Z' }), null, 2) + '\n')
    const ok = spawnSync(process.execPath, [SCRIPT, '--check', '--files', 'infra/m/x.js'], { cwd: dir, encoding: 'utf8' })
    assert.equal(ok.status, 0, ok.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
