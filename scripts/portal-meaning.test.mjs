/**
 * @file scripts/portal-meaning.test.mjs
 * @role Смысловая проверка: разбор вердикта, косинус, ближайшие фрагменты.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { parseVerdict, cosine, decodeVector, nearest } from './portal-meaning.mjs'

test('вердикт: OK, GAP и мусор', () => {
  assert.equal(parseVerdict('OK\nпокрыто полностью').verdict, 'OK')
  assert.equal(parseVerdict('GAP\nнет команды /tokens').verdict, 'GAP')
  assert.equal(parseVerdict('не знаю').verdict, 'UNKNOWN')
})

test('косинус: одинаковые — 1, противоположные — -1', () => {
  assert.ok(Math.abs(cosine([1, 0], [1, 0]) - 1) < 1e-9)
  assert.ok(Math.abs(cosine([1, 0], [-1, 0]) + 1) < 1e-9)
})

test('вектор из индекса: base64 float32', () => {
  const floats = new Float32Array([0.5, -0.25])
  const base64 = Buffer.from(floats.buffer).toString('base64')
  const back = decodeVector(base64)
  assert.equal(back.length, 2)
  assert.ok(Math.abs(back[0] - 0.5) < 1e-6 && Math.abs(back[1] + 0.25) < 1e-6)
})

test('ближайшие фрагменты: страницы фильтруются и сортируются', () => {
  const v = (arr) => Buffer.from(Float32Array.from(arr).buffer).toString('base64')
  const index = {
    files: {
      'docs/portal/a.md': { chunks: [{ line: 1, text: 'близко', vec: v([1, 0]) }, { line: 2, text: 'далеко', vec: v([0, 1]) }] },
      'docs/other.md': { chunks: [{ line: 1, text: 'чужая', vec: v([1, 0]) }] },
    },
  }
  const hits = nearest({ vector: [1, 0], index })
  assert.equal(hits.length, 2, 'только docs/portal/')
  assert.equal(hits[0].text, 'близко')
  assert.equal(hits[1].text, 'далеко')
})
