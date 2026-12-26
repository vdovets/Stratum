import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expectedBlocks, blocksShort, replyGate, RATIO_STEPS } from './blocks-threshold.mjs'

test('порог «Простыми словами»: одна формула, ceil, минимум одна строка', () => {
  assert.equal(expectedBlocks(0), 1)
  assert.equal(expectedBlocks(40), 1)
  assert.equal(expectedBlocks(41), 2, '41 шаг уже требует второй строки')
  assert.equal(expectedBlocks(272), 7)
  assert.equal(expectedBlocks(482), 13, '482 шага — 13 строк, а не 12: ceil, а не floor')
  assert.equal(expectedBlocks(74), 2, '74 шага — машинный минимум 2 строки')
  assert.equal(RATIO_STEPS, 40)
})

test('blocksShort — строгая проверка нижней границы (scripts ниже порога предупреждают, отказывают при нуле)', () => {
  assert.equal(blocksShort(482, 12).ok, false, '12 строк при 482 шагах — мало')
  assert.equal(blocksShort(482, 13).ok, true)
  assert.equal(blocksShort(0, 0).ok, false, 'пустая сессия без строк — отказ')
  assert.equal(blocksShort(10, 1).ok, true)
  assert.equal(blocksShort(74, 1).ok, false, '74 шага, одна строка — ниже машинной нормы')
  assert.equal(blocksShort(74, 2).ok, true, 'две строки — минимум')
  assert.equal(blocksShort(74, 3).ok, true, 'три строки проходят порог')
});

test('replyGate: даже без пропусков проверяет нижнюю границу ceil(шагов/40)', () => {
  assert.equal(replyGate({ steps: 74, blocks: 1, visibleReplies: 1, unchecked: [] }).ok, false)
  assert.equal(replyGate({ steps: 12, blocks: 1, visibleReplies: 1, unchecked: [] }).ok, true)
  assert.equal(replyGate({ steps: 12, blocks: 2, visibleReplies: 1, unchecked: [{ turn: 1, missing: ['Без ИИ'] }] }).ok, false)
});
