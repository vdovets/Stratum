import assert from 'node:assert/strict'
import test from 'node:test'
import { checkStructure } from './check-docs-structure.mjs'

const good = ['# Журнал', '', 'текст', '', '## Раздел', 'ещё текст'].join('\n')

test('checkStructure: правильная структура — без ошибок', () => {
  assert.deepEqual(checkStructure(good).errors, [])
})

test('checkStructure: нет H1 — ошибка', () => {
  const errors = checkStructure('## Раздел\nтекст').errors
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /нет заголовка H1/)
})

test('checkStructure: два H1 и не первый', () => {
  const errors = checkStructure(['вступление', '# Первый', '# Второй'].join('\n')).errors
  assert.match(errors[0].message, /второй H1/)
})

test('checkStructure: дубль абзаца подряд ловится, короткий — нет', () => {
  const long = 'а'.repeat(50)
  const dup = checkStructure(['# H', '', long, long].join('\n')).errors
  assert.match(dup[0].message, /тот же абзац/)
  const short = checkStructure(['# H', '', 'short', 'short'].join('\n')).errors
  assert.deepEqual(short, [])
})

test('checkStructure: незакрытый блок ```', () => {
  const errors = checkStructure(['# H', '', '```js', 'code'].join('\n')).errors
  assert.match(errors[0].message, /незакрытый блок/)
})
