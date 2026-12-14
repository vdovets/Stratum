import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expectedBlocks, blocksShort, RATIO_STEPS } from './blocks-threshold.mjs'

test('порог «Простыми словами»: одна формула, ceil, минимум одна строка', () => {
  assert.equal(expectedBlocks(0), 1)
  assert.equal(expectedBlocks(40), 1)
  assert.equal(expectedBlocks(41), 2, '41 шаг уже требует второй строки')
  assert.equal(expectedBlocks(272), 7)
  assert.equal(expectedBlocks(482), 13, '482 шага — 13 строк, а не 12: ceil, а не floor')
  assert.equal(RATIO_STEPS, 40)
})

test('blocksShort — тот же ответ, что у session-close и recall', () => {
  assert.equal(blocksShort(482, 12).ok, false, '12 строк при 482 шагах — мало')
  assert.equal(blocksShort(482, 13).ok, true)
  assert.equal(blocksShort(0, 0).ok, false, 'пустая сессия без строк — отказ')
  assert.equal(blocksShort(10, 1).ok, true)
})
