#!/usr/bin/env node
/**
 * @file scripts/code-review-loop.mjs
 * @role Run our module tests and update docs/portal/code-review.json (no network).
 * @exports FILE, TESTS, REVIEW, POLYGON, REQUIRED, parseTestsSummary, validateRegistry, runOne, main
 * @invariants Registry stays honest: zero-test runs are not green, statuses/streaks are
 *             validated by --check, and --review/--polygon require an explicit --status.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const FILE = 'docs/portal/code-review.json'
export const TESTS = new Set(['pass', 'fail', 'pending'])
export const REVIEW = new Set(['pass', 'findings', 'fail', 'pending'])
export const POLYGON = new Set(['pass', 'fail', 'pending'])
export const REQUIRED = 2

/** Modules whose files changed in this branch. */
export function changedModules(data, files) {
  const list = Array.isArray(files) ? files : []
  return data.modules.filter((m) => list.some((f) => f === m.path || f.startsWith(m.path.replace(/\/$/, '') + '/')))
}

/**
 * Rule (2026-12-15): after a test run the reviewer must run too.
 * Changed modules need a recorded reviewer run (`reviewAt`) not older than `testsAt`.
 */
export function reviewGate(data, files) {
  const errors = []
  for (const m of changedModules(data, files)) {
    if (!m.review || m.review === 'pending') {
      errors.push(`${m.id}: ревьюер не прогонялся (review: pending)`)
      continue
    }
    if (m.review === 'fail') {
      errors.push(`${m.id}: ревьюер нашёл блокер (review: fail)`)
      continue
    }
    const testsAt = Date.parse(m.testsAt || '')
    const reviewAt = Date.parse(m.reviewAt || '')
    if (Number.isFinite(testsAt) && (!Number.isFinite(reviewAt) || reviewAt < testsAt)) {
      errors.push(`${m.id}: после прогона тестов ревьюер не прогонялся`)
    }
  }
  return errors
}

export function parseTestsSummary(summary = '') {
  const match = /^pass (\d+)(?:, fail (\d+))?$/i.exec(String(summary).trim())
  if (!match) return null
  return { pass: Number(match[1]), fail: match[2] === undefined ? 0 : Number(match[2]) }
}

export function validateRegistry(data) {
  if (!data || !Array.isArray(data.modules) || data.modules.length === 0) throw new Error('empty registry')
  const ids = new Set()
  for (const m of data.modules) {
    if (!m.id || !m.path || !m.test) throw new Error('bad module row: ' + JSON.stringify(m))
    if (ids.has(m.id)) throw new Error('duplicate module id: ' + m.id)
    ids.add(m.id)

    const tests = m.tests || 'pending'
    if (!TESTS.has(tests)) throw new Error(`${m.id}: bad tests status: ${tests}`)
    const review = m.review || 'pending'
    if (!REVIEW.has(review)) throw new Error(`${m.id}: bad review status: ${review}`)
    const polygon = m.polygon || 'pending'
    if (!POLYGON.has(polygon)) throw new Error(`${m.id}: bad polygon status: ${polygon}`)

    if (tests === 'pass') {
      if (!(Number(m.testsStreak) >= 1)) throw new Error(`${m.id}: pass without a green run`)
      const parsed = parseTestsSummary(m.testsSummary)
      if (!parsed || parsed.pass <= 0 || parsed.fail !== 0) {
        throw new Error(`${m.id}: pass with empty or failed summary: ${m.testsSummary}`)
      }
    } else if (Number(m.testsStreak || 0) !== 0) {
      throw new Error(`${m.id}: ${tests} with non-zero tests streak`)
    }

    if (review === 'pass') {
      if (!(Number(m.reviewStreak) >= 1)) throw new Error(`${m.id}: review pass without a green run`)
    } else if (Number(m.reviewStreak || 0) !== 0) {
      throw new Error(`${m.id}: ${review} with non-zero review streak`)
    }

    if (polygon === 'pass') {
      if (!(Number(m.polygonStreak) >= 1)) throw new Error(`${m.id}: polygon pass without a green run`)
    } else if (Number(m.polygonStreak || 0) !== 0) {
      throw new Error(`${m.id}: ${polygon} with non-zero polygon streak`)
    }
  }
  return true
}

export function runOne(m) {
  const start = Date.now()
  const r = spawnSync('bash', ['-lc', m.test], { encoding: 'utf8', timeout: 120000 })
  const out = `${r.stdout || ''}\n${r.stderr || ''}`
  const pass = (out.match(/^ℹ pass (\d+)/m) || [])[1]
  const fail = (out.match(/^ℹ fail (\d+)/m) || [])[1]
  const total = (out.match(/^ℹ tests (\d+)/m) || [])[1]
  const ran = total !== undefined ? Number(total) : Number(pass || 0) + Number(fail || 0)
  const ok = r.status === 0 && ran > 0 && Number(fail || 0) === 0
  if (ok) { m.testsStreak = (m.tests === 'pass' ? (m.testsStreak || 0) : 0) + 1; m.tests = 'pass' } else { m.testsStreak = 0; m.tests = 'fail' }
  m.testsAt = new Date().toISOString()
  m.testsSummary = `${pass !== undefined ? `pass ${pass}${fail !== undefined ? `, fail ${fail}` : ''}` : `exit ${r.status}`}${ran === 0 ? ' — 0 tests' : ''}`
  return { id: m.id, status: m.tests, streak: m.testsStreak, summary: m.testsSummary, ms: Date.now() - start }
}

export function main(argv = process.argv.slice(2), file = FILE) {
  const flag = (name) => argv.includes(name)
  const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined }
  const data = JSON.parse(readFileSync(file, 'utf8'))
  let changed = false

  if (flag('--polygon')) {
    const id = argv[argv.indexOf('--polygon') + 1]
    const status = value('--status')
    if (!status) throw new Error('--status is required: pass|fail|pending')
    if (!POLYGON.has(status)) throw new Error('polygon status must be pass|fail|pending')
    const m = data.modules.find((x) => x.id === id)
    if (!m) throw new Error('unknown module: ' + id)
    if (status === 'pass') m.polygonStreak = (m.polygon === 'pass' ? (m.polygonStreak || 0) : 0) + 1; else m.polygonStreak = 0
    m.polygon = status
    m.polygonAt = new Date().toISOString()
    m.polygonNote = value('--note') || m.polygonNote || ''
    changed = true
  } else if (flag('--review')) {
    const id = argv[argv.indexOf('--review') + 1]
    const status = value('--status')
    if (!status) throw new Error('--status is required: pass|findings|fail|pending')
    if (!REVIEW.has(status)) throw new Error('review status must be pass|findings|fail|pending')
    const m = data.modules.find((x) => x.id === id)
    if (!m) throw new Error('unknown module: ' + id)
    if (status === 'pass') m.reviewStreak = (m.review === 'pass' ? (m.reviewStreak || 0) : 0) + 1; else m.reviewStreak = 0
    m.review = status
    m.reviewNote = value('--note') || m.reviewNote || ''
    m.reviewAt = new Date().toISOString()
    changed = true
  } else if (flag('--check')) {
    validateRegistry(data)
    const filesArg = value('--files')
    const base = value('--base')
    let files = filesArg ? filesArg.split(',').map((s) => s.trim()).filter(Boolean) : null
    if (!files && base) {
      const r = spawnSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error('git diff failed: ' + (r.stderr || '').trim())
      files = (r.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean)
    }
    if (files) {
      const errors = reviewGate(data, files)
      if (errors.length) throw new Error('ревьюер не прогонялся для изменённых модулей:\n  ' + errors.join('\n  '))
    }
    console.log(`реестр кода: ${data.modules.length} модулей, чисто`)
  } else if (flag('--run') || flag('--all')) {
    const only = argv.filter((a) => !a.startsWith('-') && !['pass', 'findings', 'fail', 'pending'].includes(a))
    const ids = flag('--all') ? data.modules.map((m) => m.id) : (only.length ? only : [])
    if (!ids.length) throw new Error('use --run <id...> or --all')
    for (const id of ids) {
      const m = data.modules.find((x) => x.id === id)
      if (!m) throw new Error('unknown module: ' + id)
      const r = runOne(m)
      changed = true
      console.log(`${r.status === 'pass' && r.streak >= REQUIRED ? '✅' : r.status === 'pass' ? '◐' : '❌'} ${r.id}: ${r.summary} (${r.ms} ms)`)
    }
  } else {
    console.log('usage: --run <id...>|--all | --review <id> --status pass|findings|fail|pending | --polygon <id> --status pass|fail|pending [--note text] | --check [--base origin/main | --files a,b]')
    return 0
  }

  if (changed) {
    data.updated = new Date().toISOString()
    writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exit(main())
  } catch (error) {
    console.error('ошибка: ' + error.message)
    process.exit(1)
  }
}
