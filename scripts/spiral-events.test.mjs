/**
 * @file scripts/spiral-events.test.mjs
 * @role Шина событий Спирали: запись, чтение, фильтры, отказы и связка с заявкой.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { emit, read, stats, eventsPath } from './lib/spiral-events.mjs'
import { main as claimMain } from './session-claim.mjs'

function root() {
  return mkdtempSync(join(tmpdir(), 'spiral-events-'))
}

const at = (iso) => new Date(iso)
const session = { topic: 'спираль: события', paths: ['docs/spiral/'] }

test('событие пишется одной строкой с контрактными полями', () => {
  const dir = root()
  const record = emit({
    type: 'session.start', data: session, session: 's1', root: dir, now: at('2026-12-13T22:00:00Z'),
  })
  assert.equal(record.schema_version, 1)
  assert.equal(record.type, 'session.start')
  assert.equal(record.module, 'session')
  assert.equal(record.session, 's1')
  assert.equal(record.ts, '2026-12-13T22:00:00.000Z')

  const lines = readFileSync(eventsPath(dir), 'utf8').trim().split('\n')
  assert.equal(lines.length, 1)
  assert.deepEqual(JSON.parse(lines[0]), record)
})

test('журнал append-only: новые сверху, limit и фильтры работают', () => {
  const dir = root()
  emit({ type: 'session.start', data: session, session: 's1', root: dir, now: at('2026-12-13T22:00:00Z') })
  emit({
    type: 'diff.touched',
    data: { branch: 'feat/x', files: ['a', 'b'], count: 2 },
    session: 's1',
    root: dir,
    now: at('2026-12-13T22:01:00Z'),
  })
  emit({
    type: 'guard.finding',
    data: { guard: 'logic', findings: 2, p1: 0 },
    session: 's2',
    root: dir,
    now: at('2026-12-13T22:02:00Z'),
  })

  const all = read({ root: dir })
  assert.deepEqual(all.map((row) => row.type), ['guard.finding', 'diff.touched', 'session.start'])
  assert.equal(read({ root: dir, limit: 1 }).length, 1)
  assert.equal(read({ root: dir, type: 'diff.touched' })[0].data.count, 2)
  assert.equal(read({ root: dir, module: 'guards' })[0].data.guard, 'logic')
  assert.equal(read({ root: dir, since: '2026-12-13T22:01:30Z' }).length, 1)
  assert.deepEqual(read({ root: dir, order: 'asc' }).map((row) => row.type),
    ['session.start', 'diff.touched', 'guard.finding'])
})

test('битая строка не роняет чтение и не мешает новым событиям', () => {
  const dir = root()
  emit({ type: 'session.start', data: session, session: 's1', root: dir, now: at('2026-12-13T22:00:00Z') })
  writeFileSync(eventsPath(dir), readFileSync(eventsPath(dir), 'utf8') + '{битый json\n')
  assert.equal(read({ root: dir }).length, 1)
  emit({ type: 'guard.finding', data: { guard: 'navigator', findings: 0, p1: 0 }, session: 's1', root: dir, now: at('2026-12-13T22:03:00Z') })
  assert.equal(read({ root: dir }).length, 2)
})

test('контракт строг: неизвестный тип, пустое поле и чужой страж — отказ', () => {
  const dir = root()
  assert.throws(() => emit({ type: 'nope', data: {}, root: dir }), /неизвестный тип/)
  assert.throws(() => emit({ type: 'session.start', data: { paths: ['x'] }, root: dir }), /data\.topic/)
  assert.throws(() => emit({ type: 'guard.finding', data: { guard: 'boss', findings: 0, p1: 0 }, root: dir }), /guard = logic/)
  assert.throws(() => emit({ type: 'deploy.ok', data: { target: 'portal', version: '1.0', commit: '' }, root: dir }), /data\.commit/)
})

test('секретные поля и длинные списки путей не проходят молча', () => {
  const dir = root()
  assert.throws(() => emit({
    type: 'session.start', data: { ...session, token: 'x' }, root: dir,
  }), /секретное поле/)
  assert.throws(() => emit({
    type: 'claim.overlap',
    data: { stage: 'pr', paths: ['a'], heldBy: 'b', heldTopic: 't', nested: { password: 'x' } },
    root: dir,
  }), /секретное поле/)
  assert.throws(() => emit({
    type: 'session.start', data: { topic: 'ghp_' + 'a'.repeat(30), paths: ['docs/'] }, root: dir,
  }), /секрет в значении/)

  const files = Array.from({ length: 501 }, (_, index) => `docs/${index}.md`)
  emit({ type: 'diff.touched', data: { branch: 'feat/x', files, count: files.length }, root: dir })
  const row = read({ root: dir, type: 'diff.touched' })[0]
  assert.equal(row.data.files.length, 500)
  assert.equal(row.data.truncated, true)
})

test('длинный список режется по байтам: событие не теряется', () => {
  const dir = root()
  const files = Array.from({ length: 600 }, (_, index) =>
    `docs/${String(index).padStart(3, '0')}-${'x'.repeat(80)}.md`)
  emit({ type: 'diff.touched', data: { branch: 'feat/x', files, count: files.length }, root: dir })
  const row = read({ root: dir, type: 'diff.touched' })[0]
  assert.ok(row.data.files.length < 500)
  assert.equal(row.data.truncated, true)
  assert.ok(Buffer.byteLength(JSON.stringify(row)) <= 16384)
})

test('stats считает окно, модули и последнее событие', () => {
  const dir = root()
  emit({ type: 'session.start', data: session, session: 's1', root: dir, now: at('2026-12-13T22:00:00Z') })
  emit({ type: 'guard.finding', data: { guard: 'logic', findings: 1, p1: 0 }, session: 's1', root: dir, now: at('2026-12-12T10:00:00Z') })
  emit({ type: 'diff.touched', data: { branch: 'feat/x', files: ['a'], count: 1 }, session: 's1', root: dir, now: at('2026-12-13T21:00:00Z') })

  const result = stats({ root: dir, since: '2026-12-13T00:00:00Z' })
  assert.equal(result.total, 3)
  assert.equal(result.hits, 2)
  assert.equal(result.byModule.session, 1)
  assert.equal(result.byModule.diff, 1)
  assert.equal(result.byModule.guards, undefined)
  assert.equal(result.last.type, 'session.start')
})

test('CLI guard пишет guard.finding, stats читает его', () => {
  const dir = root()
  const cli = join(process.cwd(), 'scripts', 'spiral-event.mjs')
  const out = execFileSync(process.execPath, [
    cli, 'guard', 'logic', '--findings', '2', '--p1', '0', '--note', 'tooling: тест', '--root', dir, '--session', 's1',
  ], { encoding: 'utf8' })
  assert.match(out, /записано: guard\.finding · logic/)
  const row = read({ root: dir })[0]
  assert.equal(row.type, 'guard.finding')
  assert.equal(row.data.findings, 2)

  const statsOut = execFileSync(process.execPath, [
    cli, 'stats', '--root', dir, '--since-hours', '24',
  ], { encoding: 'utf8' })
  assert.match(statsOut, /события Спирали: 1 за 24 ч/)
})

test('CLI не превращает короткий коммит из цифр в число', () => {
  const dir = root()
  const cli = join(process.cwd(), 'scripts', 'spiral-event.mjs')
  const out = execFileSync(process.execPath, [
    cli, 'emit', 'deploy.ok', '--field', 'target=tgbridge', '--field', 'version=1.0.0',
    '--field', 'commit=1234567', '--root', dir, '--session', 's1',
  ], { encoding: 'utf8' })
  assert.match(out, /записано: deploy\.ok/)
  const row = read({ root: dir })[0]
  assert.equal(row.data.commit, '1234567')
})

test('заявка пишет session.start в общий журнал', () => {
  const dir = root()
  process.env.SPIRAL_EVENTS_ROOT = dir
  try {
    const code = claimMain(['--claim', 'docs/portal/', '--topic', 'портал: тест', '--root', dir, '--session', 's1'])
    assert.equal(code, 0)
    const rows = read({ root: dir })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].type, 'session.start')
    assert.equal(rows[0].data.topic, 'портал: тест')
    assert.deepEqual(rows[0].data.paths, ['docs/portal/'])
  } finally {
    delete process.env.SPIRAL_EVENTS_ROOT
  }
})

test('пересечение заявок пишет claim.overlap, а не только строку в консоль', () => {
  const dir = root()
  mkdirSync(join(dir, '.cache', 'session-claims'), { recursive: true })
  writeFileSync(join(dir, '.cache', 'session-claims', 'other.json'), JSON.stringify({
    session: 'other', topic: 'бот', paths: ['projects/tgbridge/src/'], ttl: 60, ts: Date.now(),
  }))
  process.env.SPIRAL_EVENTS_ROOT = dir
  try {
    const code = claimMain(['--check', 'projects/tgbridge/src/ui.js', '--root', dir, '--session', 's2'])
    assert.equal(code, 1)
    const row = read({ root: dir })[0]
    assert.equal(row.type, 'claim.overlap')
    assert.equal(row.data.stage, 'check')
    assert.equal(row.data.heldBy, 'other')
    assert.deepEqual(row.data.paths, ['projects/tgbridge/src/'])
  } finally {
    delete process.env.SPIRAL_EVENTS_ROOT
  }
})

test('claim.overlap пишет только пересекшиеся пути, а не весь запрос', () => {
  const dir = root()
  mkdirSync(join(dir, '.cache', 'session-claims'), { recursive: true })
  writeFileSync(join(dir, '.cache', 'session-claims', 'other.json'), JSON.stringify({
    session: 'other', topic: 'бот', paths: ['projects/tgbridge/src/'], ttl: 60, ts: Date.now(),
  }))
  process.env.SPIRAL_EVENTS_ROOT = dir
  try {
    const code = claimMain(['--claim', 'projects/tgbridge/src/,docs/other/', '--topic', 't', '--root', dir, '--session', 's2'])
    assert.equal(code, 1)
    const row = read({ root: dir })[0]
    assert.equal(row.type, 'claim.overlap')
    assert.equal(row.data.stage, 'claim')
    assert.deepEqual(row.data.paths, ['projects/tgbridge/src/'])
  } finally {
    delete process.env.SPIRAL_EVENTS_ROOT
  }
})

test('ошибка журнала не ломает заявку', () => {
  const claimsRoot = root()
  const eventsRoot = root()
  writeFileSync(join(eventsRoot, '.cache'), 'not a dir')
  process.env.SPIRAL_EVENTS_ROOT = eventsRoot
  try {
    const code = claimMain(['--claim', 'docs/', '--topic', 'т', '--root', claimsRoot, '--session', 's1'])
    assert.equal(code, 0)
    assert.ok(existsSync(join(claimsRoot, '.cache', 'session-claims', 's1.json')))
  } finally {
    delete process.env.SPIRAL_EVENTS_ROOT
  }
})

test('старый журнал из .cache переносится в var/spiral', () => {
  const dir = root()
  mkdirSync(join(dir, '.cache', 'spiral'), { recursive: true })
  writeFileSync(join(dir, '.cache', 'spiral', 'events.jsonl'),
    '{"v":1,"ts":"2026-12-13T22:00:00.000Z","type":"session.start","module":"session","session":"s1","data":{"topic":"t","paths":["docs/"]}}\n')
  const rows = read({ root: dir })
  assert.equal(rows.length, 1)
  assert.ok(existsSync(join(dir, 'var', 'spiral', 'events.jsonl')))
  assert.equal(rows[0].type, 'session.start')
})
