import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSessionBlocks } from './session-blocks-check.mjs'

test('без DSH_SESSION_ID шаг не блокирует PR (CI/локальная оболочка)', () => {
  const result = checkSessionBlocks({ session: '' })
  assert.equal(result.ok, true)
  assert.equal(result.skipped, true)
  assert.match(result.out, /DSH_SESSION_ID пуст/)
})

test('нет журнала или ноль строк — отказ', () => {
  const missing = checkSessionBlocks({ session: 'session-x', report: null })
  assert.equal(missing.ok, false)
  assert.match(missing.out, /журнал сессии не найден/)
  const zero = checkSessionBlocks({ session: 'session-x', report: { steps: 107, replies: 5, blocks: 0 } })
  assert.equal(zero.ok, false)
  assert.match(zero.out, /ни одной строки/)
  assert.match(zero.out, /ожидалось не меньше 3/)
})

test('короткая сессия проходит, длинная с недобором — предупреждение', () => {
  const short = checkSessionBlocks({ session: 'session-x', report: { steps: 12, replies: 3, blocks: 1 } })
  assert.equal(short.ok, true)
  assert.doesNotMatch(short.out, /внимание:/)
  const long = checkSessionBlocks({ session: 'session-x', report: { steps: 272, replies: 12, blocks: 3 } })
  assert.equal(long.ok, true)
  assert.match(long.out, /внимание:.*ожидалось не меньше 7/)
})
