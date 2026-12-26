import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pickCard, closeCard } from './session-close.mjs'

const card = (branch = 'feat/x-1', guards = 'логик 1, навигатор 1, методист 1') => `---
topic: Тема
branch: ${branch}
pr: —
status: в работе
date: 2026-01-01
guards: ${guards}
---
# Карточка
`

test('pickCard: находит карточку по токену ветки', () => {
  const files = [
    { path: 'docs/sessions/a.md', text: card('docs/a-1 → docs/a-2') },
    { path: 'docs/sessions/b.md', text: card('docs/b-10') },
  ]
  assert.equal(pickCard(files, 'docs/a-2').path, 'docs/sessions/a.md')
  assert.equal(pickCard(files, 'docs/b-1'), null, 'подстрока не считается')
})

test('closeCard: ставит PR, sha и статус влито, остальное не трогает', () => {
  const out = closeCard(card(), { pr: 42, sha: 'abc1234' })
  assert.match(out, /^pr: "#42 — влит abc1234"$/m)
  assert.match(out, /^status: влито$/m)
  assert.match(out, /^guards: логик 1, навигатор 1, методист 1$/m)
  assert.match(out, /^topic: Тема$/m)
})

test('closeCard: карточка без guards — ошибка', () => {
  assert.throws(() => closeCard('---\ntopic: t\nbranch: b\n---\n', { pr: 1, sha: 'a' }), /guards/)
})

test('session-close: в строке итога нет убранной переменной sha', () => {
  const src = readFileSync(new URL('./session-close.mjs', import.meta.url), 'utf8')
  const log = src.split('\n').find((line) => line.includes('будет закрыта'))
  assert.ok(log.includes('info.sha'), 'в итоге нужен настоящий sha из PR')
})

test('session-close зовёт проверку портала и не падает от её отказа', async () => {
  const { runPortalCheck } = await import('./session-close.mjs')
  const calls = []
  const ok = runPortalCheck({ run: (...args) => { calls.push(args); return '' } })
  assert.deepEqual(calls[0][1], ['scripts/portal-sync.mjs', '--check', '--base', 'origin/main'])
  assert.equal(ok.ok, true)

  const fail = () => { const e = new Error('fail'); e.status = 1; throw e }
  const bad = runPortalCheck({ run: fail })
  assert.equal(bad.ok, false)
})

test('session-close: гейт «Простыми словами» — отказ без единой строки', async () => {
  const { checkBlocks } = await import('./session-close.mjs')
  const bad = checkBlocks({ steps: 107, replies: 12, blocks: 0 })
  assert.equal(bad.ok, false, 'ноль строк — отказ, а не предупреждение')
  assert.match(bad.failed, /ни одной строки «Простыми словами»/)
  assert.equal(bad.warnings.length, 1, 'долгая сессия получает и предупреждение о норме')

  const good = checkBlocks({ steps: 107, replies: 12, blocks: 3 })
  assert.equal(good.ok, true)
  assert.deepEqual(good.warnings, [])

  const short = checkBlocks({ steps: 12, blocks: 1 })
  assert.equal(short.ok, true, 'короткая сессия — одна строка это норма')
  assert.deepEqual(short.warnings, [])

  const unknown = checkBlocks(null)
  assert.equal(unknown.ok, false, 'нет журнала — отказ: слепой гейт дороже (fail-closed)')
  assert.match(unknown.failed, /журнал сессии не найден/)

  const many = checkBlocks({ steps: 272, blocks: 7 })
  assert.equal(many.ok, true, 'семь строк при 272 шагах — норма ceil(272/40), одна на 40 шагов')
  assert.deepEqual(many.warnings, [], 'предупреждения нет, если норма выполнена')
})

test('session-close: гейт R-27 проверяет каждую видимую реплику-итог', async () => {
  const { checkBlocks } = await import('./session-close.mjs')
  const report = { steps: 12, replies: 3, blocks: 2, visibleReplies: 2, unchecked: [{ turn: 2, missing: ['Без ИИ'] }] }
  const bad = checkBlocks(report)
  assert.equal(bad.ok, false)
  assert.match(bad.failed, /ход 2: нет «Без ИИ»/)
  const ok = checkBlocks({ ...report, unchecked: [] })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.warnings, [])
  const short = checkBlocks({ steps: 74, replies: 3, blocks: 1, visibleReplies: 1, unchecked: [] })
  assert.equal(short.ok, false, 'даже без пропусков нижний порог ceil(шагов/40) обязателен')
  assert.match(short.failed, /нижней границы 2/)
})

test('pickCard: сессия находится и по session:, и по истории branches:', async () => {
  const { pickCard } = await import('./session-close.mjs')
  const text = `---
topic: Тема
session: session-abc
branch: fix/last-1
branches: [feat/first-1, docs/second-2]
status: влито
date: 2026-01-01
guards: логик 1, навигатор 1, методист 1
---
`
  const files = [{ path: 'docs/sessions/a.md', text }]
  assert.equal(pickCard(files, { branch: 'fix/last-1' }).path, 'docs/sessions/a.md', 'активная ветка')
  assert.equal(pickCard(files, { branch: 'feat/first-1' }).path, 'docs/sessions/a.md', 'влитая из истории')
  assert.equal(pickCard(files, { session: 'session-abc' }).path, 'docs/sessions/a.md', 'по id сессии')
  assert.equal(pickCard(files, { branch: 'feat/other-9' }), null, 'чужая ветка не находится')
})

test('closeGate: без ## Долги, с открытым долгом или без проверки «нет» — отказ', async () => {
  const { closeGate } = await import('./session-close.mjs')
  const base = `---
topic: Тема
session: session-x
branch: feat/x-1
worktree: .worktrees/x-1
status: в работе
date: 2026-12-18
guards: логик 1
---
# Карточка
`
  const noDebts = closeGate({ text: base, root: null, today: '2026-12-18', claims: [], worktrees: [], branchExists: () => false })
  assert.equal(noDebts.ok, false)
  assert.match(noDebts.errors.join(' '), /нет раздела «Долги»/)
  const open = base + '\n## Долги\n\n1. **Долг:** остался — без ответа.\n'
  const openVerdict = closeGate({ text: open, root: null, today: '2026-12-18', claims: [], worktrees: [], branchExists: () => false })
  assert.equal(openVerdict.ok, false)
  assert.match(openVerdict.errors.join(' '), /долг без исхода/)
  const bareNone = base + '\n## Долги\n\n- нет\n'
  const noneVerdict = closeGate({ text: bareNone, root: null, today: '2026-12-18', claims: [], worktrees: [], branchExists: () => false })
  assert.equal(noneVerdict.ok, false)
  assert.match(noneVerdict.errors.join(' '), /проверено/)
  const good = base + '\n## Долги\n\n- нет — проверено: тест, 2026-12-18, проверка\n'
  const ok = closeGate({ text: good, root: null, today: '2026-12-18', claims: [], worktrees: [], branchExists: () => false })
  assert.equal(ok.ok, true, ok.errors.join(' | '))
})

test('closeGate: неснятая заявка, неубранное дерево/ветка — отказ, запись «оставлены» — ок', async () => {
  const { closeGate } = await import('./session-close.mjs')
  const text = `---
topic: Тема
session: session-x
branch: feat/x-1
worktree: .worktrees/x-1
status: в работе
date: 2026-12-18
guards: логик 1
---
# Карточка

## Долги

- нет — проверено: тест, 2026-12-18, проверка
`
  const base = { text, root: null, today: '2026-12-18' }
  const claim = closeGate({ ...base, claims: [{ id: 'session-x', session: 'session-x' }], worktrees: ['/repo/.worktrees/x-1'], branchExists: () => true })
  assert.equal(claim.ok, false)
  assert.match(claim.errors.join(' '), /заявка не снята/)
  assert.match(claim.errors.join(' '), /дерево не убрано/)
  assert.match(claim.errors.join(' '), /ветка не убрана/)
  const kept = closeGate({ ...base, text: text + '\nоставлены ветка и дерево — причина: ждём деплой\n', claims: [], worktrees: ['/repo/.worktrees/x-1'], branchExists: () => true })
  assert.equal(kept.ok, true, kept.errors.join(' | '))
})

test('closeCard: архив — state archived и last-touched', async () => {
  const { closeCard } = await import('./session-close.mjs')
  const out = closeCard('---\ntopic: Тема\nbranch: feat/x-1\nstate: active\nlast-touched: 2026-12-10\npr: —\nstatus: в работе\ndate: 2026-12-18\nguards: логик 1\n---\nx', { pr: 9, sha: 'abc1234', today: '2026-12-18' })
  assert.match(out, /^status: влито$/m)
  assert.match(out, /^state: archived$/m)
  assert.match(out, /^last-touched: 2026-12-18$/m)
})

test('checkGoalPlan: журнал без отчёта — отказ, нарушения называют ход', async () => {
  const { checkGoalPlan } = await import('./session-close.mjs')
  assert.equal(checkGoalPlan(null).ok, false)
  assert.equal(checkGoalPlan({ ok: true, violations: [] }).ok, true)
  const bad = checkGoalPlan({ ok: false, violations: [{ turn: 2, detail: 'нет плана: todo_write не вызван' }] })
  assert.equal(bad.ok, false)
  assert.match(bad.failed, /ход 2/)
  assert.match(bad.failed, /todo_write/)
})
