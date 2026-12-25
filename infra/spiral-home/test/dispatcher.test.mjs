import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LIMITS, questionState, readQuestions, readEditorialQueue, readLatestReport, shapeDispatcher, dispatcherData, readClaims, readWatchdog,
  plainDebt, readLedgerDebts,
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
      { file: 'docs/sessions/a.md', topic: 'Работа A', branch: 'feat/a', state: 'ready', lastTouched: '2026-12-18', worktreeExists: true, debts: { present: true, open: 0 }, session: 'session-a', prInfo: { number: 840, title: 'PR A', branch: 'feat/a', url: 'https://github.com/vdovets/Stratum/pull/840', checks: 'success', review: 'approved', draft: false }, pr: '' },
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
    claims: [{ id: 'c1', session: 'session-b', topic: 'Работа B', paths: ['docs/'], ttl: 90, ageMin: 5, remainingMin: 85 }],
    questions: [{ id: 'q1', text: 'A или B?', status: 'open', card: 'docs/sessions/a.md', ttlDays: 3, options: ['A', 'B'], recommend: 'A' }],
  })
  assert.equal(data.ok, true)
  assert.equal(data.limits.openPrs, LIMITS.openPrs)
  assert.equal(data.quotas.openPrs, 1, 'счётчик PR и список — из одного среза')
  assert.equal(data.quotas.claims, 1)
  assert.equal(data.quotas.byState.ready, 1)
  assert.equal(data.quotas.withoutDebts, 1, 'только активная карточка без ## Долги, архив не считается')
  assert.equal(data.quotas.worktreeCards, 1)
  assert.equal(data.worksTotal, 2)
  assert.equal(data.works[0].title, 'Работа A')
  assert.equal(data.works[0].order, 1)
  assert.equal(data.works[0].rank, 2)
  assert.equal(data.works[0].session, 'session-a')
  assert.equal(data.works[0].pr, '#840')
  assert.equal(data.works[0].prUrl, 'https://github.com/vdovets/Stratum/pull/840')
  assert.equal(data.works[1].order, 2)
  assert.equal(data.works[1].reason, 'stale/parked')
  assert.equal(data.prs.length, 1)
  assert.equal(data.prs[0].number, 840)
  assert.equal(data.prs[0].checks, 'success')
  assert.equal(data.claims.length, 1)
  assert.equal(data.claims[0].session, 'session-b')
  assert.equal(data.questions.length, 1)
  assert.equal(data.questions[0].options[0], 'A')
  assert.equal(data.questions[0].recommend, 'A')
  assert.equal(data.questionsTotal, 1)
})

test('dispatcherData: два вызова скрипта, ошибка не скрывается', async () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'scripts'), { recursive: true })
    writeFileSync(join(root, 'scripts', 'session-dispatcher.mjs'), '// stub\n')
    const run = async (_cmd, args) => {
      if (args.includes('--inventory')) {
        return { stdout: JSON.stringify({ summary: { cards: 2, byState: { active: 2 }, openPrs: 1, claims: 1, openQuestions: 0, expiredQuestions: 0, debtsOpen: 0, ledgerOpen: 4 }, rows: [{ file: 'docs/sessions/x.md', topic: 'X', session: 's-x', prInfo: { number: 1, title: 'PR X', branch: 'feat/x', url: 'https://github.com/vdovets/Stratum/pull/1', checks: 'success', review: 'approved', draft: false } }] }) }
      }
      return { stdout: JSON.stringify({ queue: [{ kind: 'active', rank: 3, file: 'docs/sessions/x.md', topic: 'X', lastTouched: '2026-12-18', reason: 'старейшая' }] }) }
    }
    const data = await dispatcherData({ root, now: NOW, run, limit: 5 })
    assert.equal(data.ok, true)
    assert.equal(data.quotas.openPrs, 1, 'список и счётчик — из одного среза строк')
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

test('readClaims: только живые заявки с TTL и полями для вкладки', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, '.cache', 'session-claims'), { recursive: true })
    writeFileSync(join(root, '.cache', 'session-claims', 'live.json'), JSON.stringify({ session: 'session-live', topic: 'Тема', paths: ['docs/a'], ttl: 90, ts: NOW - 5 * 60000 }))
    writeFileSync(join(root, '.cache', 'session-claims', 'old.json'), JSON.stringify({ session: 'session-old', topic: 'Старая', paths: ['docs/b'], ttl: 1, ts: NOW - 5 * 60000 }))
    const rows = readClaims(root, NOW)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].id, 'live')
    assert.equal(rows[0].session, 'session-live')
    assert.equal(rows[0].ageMin, 5)
    assert.equal(rows[0].remainingMin, 85)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('readWatchdog: нет файла — present:false с подсказкой; с файлом — алерты и порог', () => {
  const root = tempRoot()
  try {
    const missing = readWatchdog(root, NOW)
    assert.equal(missing.present, false)
    assert.match(missing.note, /session-watchdog/)
    mkdirSync(join(root, 'var'), { recursive: true })
    writeFileSync(join(root, 'var', 'session-watchdog.json'), JSON.stringify({
      checkedAt: new Date(NOW - 10 * 60000).toISOString(), thresholdMin: 30, total: 3,
      alerts: [{ id: 'a', title: 'завис', ageMin: 61 }],
    }))
    const wd = readWatchdog(root, NOW)
    assert.equal(wd.present, true)
    assert.equal(wd.stale, false)
    assert.equal(wd.alerts.length, 1)
    assert.equal(wd.alerts[0].ageMin, 61)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('readWatchdog: снимок старше часа — stale с пометкой', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'var'), { recursive: true })
    writeFileSync(join(root, 'var', 'session-watchdog.json'), JSON.stringify({
      checkedAt: new Date(NOW - 2 * 3600000).toISOString(), thresholdMin: 30, total: 0, alerts: [],
    }))
    const wd = readWatchdog(root, NOW)
    assert.equal(wd.stale, true)
    assert.match(wd.note, /устарели/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('shapeDispatcher: watchdog попадает в ответ и есть fallback', () => {
  const withWd = shapeDispatcher({ watchdog: { present: true, alerts: [], total: 1 } })
  assert.equal(withWd.watchdog.present, true)
  assert.equal(withWd.watchdog.total, 1)
  const without = shapeDispatcher({})
  assert.equal(without.watchdog.present, false)
  assert.match(without.watchdog.note, /session-watchdog/)
})

test('readLedgerDebts: открытые долги с простым объяснением, закрытые не попадают', () => {
  const root = tempRoot()
  try {
    const empty = readLedgerDebts(root)
    assert.equal(empty.present, false)
    assert.equal(empty.open, 0)
    mkdirSync(join(root, 'inbox', 'duty'), { recursive: true })
    writeFileSync(join(root, 'inbox', 'duty', 'ledger.md'), [
      '- [ ] P2. 2026-12-20: портал не видит 5xx — нужно проверить внутренние страницы',
      '- [ ] P3. 2026-12-21: улучшить подсказку — детали в docs/x.md',
      '- [x] P2. 2026-12-22: старый долг — ЗАКРЫТО (строка 4): причина',
      '',
    ].join('\n'))
    const data = readLedgerDebts(root)
    assert.equal(data.present, true)
    assert.equal(data.open, 2)
    assert.equal(data.source, 'inbox/duty/ledger.md')
    assert.equal(data.items[0].line, 1)
    assert.equal(data.items[0].priority, 'P2')
    assert.equal(data.items[0].what, 'портал не видит 5xx')
    assert.match(data.items[0].details, /внутренние страницы/)
    assert.match(data.items[0].importance, /Важно/)
    assert.match(data.items[0].purpose, /строка 1/)
    assert.match(data.items[1].importance, /Не срочно/)
    const plain = plainDebt({ lineNo: 9, priority: '', text: 'без тире' })
    assert.equal(plain.what, 'без тире')
    assert.match(plain.importance, /Приоритет не назначен/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('shapeDispatcher: ledger попадает в ответ и обновляет счётчик ledgerOpen', () => {
  const data = shapeDispatcher({
    ledger: { present: true, open: 2, source: 'inbox/duty/ledger.md', items: [{ line: 1, priority: 'P2', what: 'a', details: 'b', importance: 'c', purpose: 'd', text: 'a — b' }] },
  })
  assert.equal(data.ledger.present, true)
  assert.equal(data.ledger.items.length, 1)
  assert.equal(data.quotas.ledgerOpen, 2, 'счётчик идёт из живого ledger, а не из старого снимка')
  const fallback = shapeDispatcher({})
  assert.equal(fallback.ledger.present, false)
})
