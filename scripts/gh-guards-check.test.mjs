import test from 'node:test'
import assert from 'node:assert/strict'
import { run } from './gh-guards-check.mjs'

const card = `---
topic: Тема
branch: feat/x-1
pr: —
status: в работе
date: 2026-01-01
guards: логик 1, навигатор 1, методист 1
---
# x
`
const files = [{ path: 'docs/sessions/2026-01-01-x.md', text: card }]

test('run: карточка со стражами проходит', () => {
  assert.equal(run({ branch: 'feat/x-1', files }), 0)
})

test('run: карточки нет — отказ', () => {
  assert.equal(run({ branch: 'docs/none-1', files }), 1)
})

test('run: обход с причиной в теле PR проходит, без причины — отказ', () => {
  const reason = 'закрытие карточек после мержа'
  assert.equal(run({ branch: 'docs/none-1', files, bypass: reason, body: 'текст PR: ' + reason }), 0)
  assert.equal(run({ branch: 'docs/none-1', files, bypass: reason, body: 'без причины' }), 1)
})

test('run: CI узнаёт причину из маркера в теле, без флага', () => {
  const body = 'текст PR\n\nguards-bypass: правка журнала деплоя\n'
  assert.equal(run({ branch: 'docs/none-1', files, body }), 0, 'маркер — единственный путь для CI')
  assert.equal(run({ branch: 'docs/none-1', files, body: 'текст без маркера' }), 1)
  assert.equal(run({ branch: 'docs/none-1', files, body: 'guards-bypass: причина\n' }), 0)
})
