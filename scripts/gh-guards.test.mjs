/**
 * @file scripts/gh-guards.test.mjs
 * @role Гейт «стражи до публикации»: pending, отсутствие поля и отсутствие карточки
 *       останавливают PR; поле читается только из шапки.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { branchTokens, cardBranch, guardsState, cardsForBranch, checkGuards, readBypass, withBypassMarker } from './lib/gh-guards.mjs'

const card = (branch, guards = null) => `---
topic: Пример
branch: ${branch}
pr: —
status: в работе
date: 2026-12-12
${guards === null ? '' : `${guards}\n`}---
# Карточка

## Сделано
`

test('cardBranch: ветка из шапки, пустая строка без поля', () => {
  assert.equal(cardBranch(card('feat/x-1')), 'feat/x-1')
  assert.equal(cardBranch('# без шапки\nbranch: feat/y\n'), '')
})

test('guardsState: нет поля и pending — pending; числа — done', () => {
  assert.equal(guardsState(card('feat/x-1')).state, 'pending')
  assert.equal(guardsState(card('feat/x-1', 'guards: pending')).state, 'pending')
  assert.equal(guardsState(card('feat/x-1', 'guards: логик 3')).state, 'pending')
  const done = guardsState(card('feat/x-1', 'guards: логик 3, навигатор 2, методист 1'))
  assert.equal(done.state, 'done')
  assert.deepEqual([done.logic, done.navigator, done.methodist], [3, 2, 1])
})

test('cardsForBranch: совпадение по токену, а не по подстроке', () => {
  const files = [
    { path: 'docs/sessions/a.md', text: card('feat/x-1') },
    { path: 'docs/sessions/b.md', text: card('feat/x-1 → feat/x-2') },
    { path: 'docs/sessions/c.md', text: card('feat/x-10') },
    { path: 'docs/other.md', text: card('feat/x-1') },
  ]
  assert.deepEqual(cardsForBranch('feat/x-2', files).map((f) => f.path), ['docs/sessions/b.md'])
  assert.deepEqual(cardsForBranch('feat/x-1', files).map((f) => f.path), ['docs/sessions/a.md', 'docs/sessions/b.md'])
  assert.deepEqual(cardsForBranch('feat/x-10', files).map((f) => f.path), ['docs/sessions/c.md'])
})

test('checkGuards: pending останавливает, done пропускает, без карточки — отказ', () => {
  const pending = checkGuards({
    branch: 'feat/x-1',
    files: [{ path: 'docs/sessions/a.md', text: card('feat/x-1', 'guards: pending') }],
  })
  assert.equal(pending.ok, false)
  assert.match(pending.reason, /guards: pending/)

  const missing = checkGuards({
    branch: 'feat/x-1',
    files: [{ path: 'docs/sessions/a.md', text: card('feat/x-1') }],
  })
  assert.equal(missing.ok, false)

  const done = checkGuards({
    branch: 'feat/x-1',
    files: [{ path: 'docs/sessions/a.md', text: card('feat/x-1', 'guards: логик 4, навигатор 10, методист 3') }],
  })
  assert.equal(done.ok, true)
  assert.match(done.reason, /логик 4/)

  const bodyOnly = checkGuards({
    branch: 'feat/x-1',
    files: [{ path: 'docs/sessions/a.md', text: `---\ntopic: t\nbranch: feat/x-1\n---\n# Карточка\nguards: логик 1, навигатор 1, методист 1\n` }],
  })
  assert.equal(bodyOnly.ok, false, 'поле в теле не считается — только шапка')

  const noCard = checkGuards({ branch: 'chore/no-card-1', files: [] })
  assert.equal(noCard.ok, false)
  assert.match(noCard.reason, /карточки сессии для ветки нет/)
})

test('readBypass: флаг важнее маркера, маркер читается из тела', () => {
  const body = 'текст PR\n\nguards-bypass: правка журнала деплоя\n'
  assert.equal(readBypass({ body }), 'правка журнала деплоя')
  assert.equal(readBypass({ body, bypass: 'явный флаг' }), 'явный флаг')
  assert.equal(readBypass({ body: 'без маркера' }), '')
})

test('withBypassMarker: добавляет строку один раз и не плодит дубли', () => {
  const once = withBypassMarker('тело', 'правка журнала')
  assert.match(once, /guards-bypass: правка журнала/)
  assert.equal(withBypassMarker(once, 'другая причина'), once, 'второй маркер не добавляем')
  assert.equal(withBypassMarker('', 'x'), 'guards-bypass: x\n')
})

test('branchTokens: «+», «,» и «→» дают отдельные ветки', () => {
  assert.deepEqual(branchTokens(card('feat/a-1 + feat/b-2')), ['feat/a-1', 'feat/b-2'])
  assert.deepEqual(branchTokens(card('feat/a-1, docs/b-2, fix/c-3')), ['feat/a-1', 'docs/b-2', 'fix/c-3'])
  assert.deepEqual(branchTokens(card('feat/a-1')), ['feat/a-1'])
})

test('checkGuards: история веток в branches: активной ветке не мешает', () => {
  const text = card('feat/b-2', 'guards: логик 1, навигатор 1, методист 1').replace('branch: feat/b-2', 'branch: feat/b-2\nbranches: [feat/a-1, docs/c-3]')
  const active = checkGuards({ branch: 'feat/b-2', files: [{ path: 'docs/sessions/a.md', text }] })
  assert.equal(active.ok, true, 'одна активная ветка при истории — это норма')
  const past = checkGuards({ branch: 'feat/a-1', files: [{ path: 'docs/sessions/a.md', text }] })
  assert.equal(past.ok, true, 'влитая ветка из истории тоже находит карточку')
})

test('checkGuards: карточка на несколько веток — отказ с числом и оговоркой', () => {
  const multi = checkGuards({
    branch: 'feat/a-1',
    files: [{ path: 'docs/sessions/a.md', text: card('feat/a-1 + feat/b-2', 'guards: логик 1, навигатор 1, методист 1') }],
  })
  assert.equal(multi.ok, false)
  assert.match(multi.reason, /в поле branch: 2 ветки/)
  assert.match(multi.reason, /перенесите в branches:/)
  const closed = checkGuards({
    branch: 'feat/a-1',
    files: [{ path: 'docs/sessions/a.md', text: card('feat/a-1 + feat/b-2', 'guards: логик 1, навигатор 1, методист 1').replace('status: в работе', 'status: влито') }],
  })
  assert.equal(closed.ok, true, 'история: карточка «влито» может называть несколько веток')
})

