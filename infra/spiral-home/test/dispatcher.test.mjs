import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LIMITS, questionState, readQuestions, readEditorialQueue, readLatestReport, shapeDispatcher, dispatcherData,
} from '../dispatcher.mjs'

const NOW = Date.parse('2026-12-18T10:00:00Z')

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'spiral-dispatcher-'))
}

test('questionState: TTL 3 дня, ответ закрывает вопрос', () => {
  const q = { status: 'open', createdAt: new Date(NOW).toISOString(), ttlDays: 3 }
  assert.equal(questionState(q, NOW), 'open')
  assert.equal(questionState(q, NOW + 4 * 86400000), 'expired')
  assert.equal(questionState({ ...q, status: 'answered' }, NOW), 'answered')
})

test('readQuestions: читает .cache/dispatcher/questions.json, скрывает отвеченные', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, '.cache', 'dispatcher'), { recursive: true })
    writeFileSync(join(root, '.cache', 'dispatcher', 'questions.json'), JSON.stringify({
      questions: [
        { id: 'q1', text: 'A или B?', card: 'docs/sessions/x.md', status: 'open', createdAt: new Date(NOW).toISOString(), ttlDays: 3 },
        { id: 'q2', text: 'ответ', status: 'answered', createdAt: new Date(NOW).toISOString() },
      ],
    }))
    const rows = readQuestions(root, NOW)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].text, 'A или B?')
    assert.equal(rows[0].status, 'open')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('readEditorialQueue: без файла — пусто; с таблицей — очередь и опубликованные', () => {
  const root = tempRoot()
  try {
    const missing = readEditorialQueue(root)
    assert.equal(missing.present, false)
    mkdirSync(join(root, 'journal'), { recursive: true })
    writeFileSync(join(root, 'journal', 'topics-backlog.md'), [
      '# Очередь тем журнала',
      '| # | Тема | О чём | Источники | Статус |',
      '|---|---|---|---|---|',
      '| 1 | Тема один | О чём один | `docs/a.md` | ждёт |',
      '| 2 | Тема два | О чём два | `docs/b.md` | опубликовано 2026-12-07 /post |',
      '| 3 | Тема без последней трубы | О чём три | `docs/c.md` | ждёт',
    ].join(String.fromCharCode(10)))
    const data = readEditorialQueue(root)
    assert.equal(data.present, true)
    assert.equal(data.total, 3)
    assert.equal(data.queued, 2)
    assert.equal(data.published, 1)
    assert.equal(data.items[0].id, 3)
    assert.equal(data.items[0].queue, true)
    assert.equal(data.items[1].id, 1)
    assert.equal(data.items[1].queue, true)
    assert.equal(data.items[2].id, 2)
    assert.equal(data.items[2].queue, false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('readLatestReport: выбирает свежий *inventory*.md из docs/reports', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'docs', 'reports'), { recursive: true })
    writeFileSync(join(root, 'docs', 'reports', '2026-12-17-stack-inventory.md'), 'old')
    writeFileSync(join(root, 'docs', 'reports', '2026-12-18-session-inventory.md'), 'new')
    writeFileSync(join(root, 'docs', 'reports', 'other.md'), 'x')
    const report = readLatestReport(root)
    assert.equal(report.present, true)
    assert.match(report.path, /2026-12-18-session-inventory\.md$/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('shapeDispatcher: квоты, реестр работ по --advice, без Долги, вопросы', () => {
  const inventory = {
    summary: {
      cards: 10, byState: { archived: 3, active: 5, ready: 1, parked: 1 }, openPrs: 7, claims: 1,
      openQuestions: 0, expiredQuestions: 0, debtsOpen: 1, ledgerOpen: 116,
    },
    rows: [
      { file: 'docs/sessions/a.md', topic: 'Работа A', branch: 'feat/a', state: 'ready', lastTouched: '2026-12-18', worktreeExists: true, debts: { present: true, open: 0 }, prInfo: { number: 840 }, pr: '' },
      { file: 'docs/sessions/b.md', topic: 'Работа B', branch: 'feat/b', state: 'active', lastTouched: '2026-12-10', worktreeExists: false, debts: { present: false, open: 0 }, prInfo: null, pr: '—' },
      { file: 'docs/sessions/old.md', topic: 'Архив', branch: 'feat/old', state: 'archived', lastTouched: '2026-12-01', worktreeExists: false, debts: { present: false, open: 0 } },
    ],
  }
  const advice = {
    queue: [
      { kind: 'ready', rank: 2, file: 'docs/sessions/a.md', topic: 'Работа A', lastTouched: '2026-12-18', reason: 'PR #840: зелёный' },
      { kind: 'stale', rank: 4, file: 'docs/sessions/b.md', topic: 'Работа B', lastTouched: '2026-12-10', reason: 'stale/parked' },
    ],
  }
  const data = shapeDispatcher({
    inventory, advice, now: NOW, limit: 30,
    questions: [{ id: 'q1', text: 'A или B?', status: 'open', card: 'docs/sessions/a.md', ttlDays: 3 }],
  })
  assert.equal(data.ok, true)
  assert.equal(data.limits.openPrs, LIMITS.openPrs)
  assert.equal(data.quotas.openPrs, 7)
  assert.equal(data.quotas.byState.ready, 1)
  assert.equal(data.quotas.withoutDebts, 1, 'только активная карточка без ## Долги, архив не считается')
  assert.equal(data.quotas.worktreeCards, 1)
  assert.equal(data.worksTotal, 2)
  assert.equal(data.works[0].title, 'Работа A')
  assert.equal(data.works[0].pr, '#840')
  assert.equal(data.works[1].reason, 'stale/parked')
  assert.equal(data.questions.length, 1)
})

test('dispatcherData: два вызова скрипта, ошибка не скрывается', async () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'scripts'), { recursive: true })
    writeFileSync(join(root, 'scripts', 'session-dispatcher.mjs'), '// stub\n')
    const run = async (_cmd, args) => {
      if (args.includes('--inventory')) {
        return { stdout: JSON.stringify({ summary: { cards: 2, byState: { active: 2 }, openPrs: 3, claims: 1, openQuestions: 0, expiredQuestions: 0, debtsOpen: 0, ledgerOpen: 4 }, rows: [] }) }
      }
      return { stdout: JSON.stringify({ queue: [{ kind: 'active', rank: 3, file: 'docs/sessions/x.md', topic: 'X', lastTouched: '2026-12-18', reason: 'старейшая' }] }) }
    }
    const data = await dispatcherData({ root, now: NOW, run, limit: 5 })
    assert.equal(data.ok, true)
    assert.equal(data.quotas.openPrs, 3)
    assert.equal(data.works.length, 1)
    assert.equal(data.editorial.present, false)
    const failing = await dispatcherData({
      root, now: NOW, run: async () => { throw new Error('boom') },
    })
    assert.equal(failing.ok, false)
    assert.match(failing.errors.join(' '), /boom/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('dispatcherData: нет скрипта — явная ошибка, а не выдуманные нули', async () => {
  const root = tempRoot()
  try {
    const data = await dispatcherData({ root, now: NOW, run: async () => ({ stdout: '{}' }) })
    assert.equal(data.ok, false)
    assert.match(data.errors.join(' '), /session-dispatcher/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('readQuestions/readEditorialQueue: битый ввод — ошибка, а не тихий пустой список', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, '.cache', 'dispatcher'), { recursive: true })
    writeFileSync(join(root, '.cache', 'dispatcher', 'questions.json'), '{битый')
    assert.throws(() => readQuestions(root, NOW), /questions\.json/)
    mkdirSync(join(root, 'journal'), { recursive: true })
    mkdirSync(join(root, 'journal', 'topics-backlog.md'))
    assert.throws(() => readEditorialQueue(root), /editorial/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
