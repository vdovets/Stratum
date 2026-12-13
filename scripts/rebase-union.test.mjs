import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConflicts } from './rebase-union.mjs'

// Урок 14.12: при перебазировании обе стороны дописывали строки в таблицы
// (реестр, матрица, карта знаний). Выбор стороны терял объект, объединение —
// сохраняет оба. Здесь зафиксировано и объединение, и счётчик.

const block = (ours, theirs, tail = 'abc1234 docs: commit') =>
  `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> ${tail}\n`

test('rows from both sides survive and duplicates collapse', () => {
  const text = block('| DC-87 | старый |', '| DC-87 | старый |\n| DC-88 | новый |')
  const out = resolveConflicts(text)
  assert.match(out, /DC-87/)
  assert.match(out, /DC-88/)
  assert.equal(out.match(/DC-87/g).length, 1, 'одинаковая строка не должна задвоиться')
  assert.ok(!out.includes('<<<<<<<'))
})

test('document counter takes the larger number', () => {
  const text = block('- Строк: **243**.', '- Строк: **248**.')
  const out = resolveConflicts(text)
  assert.match(out, /Строк: \*\*248\*\*/)
  assert.ok(!out.includes('243'))
})

test('text without conflicts is returned unchanged', () => {
  const text = '# документ\n\n| A | B |\n'
  assert.equal(resolveConflicts(text), text)
})
