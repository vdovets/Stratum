/**
 * @file scripts/pr-update-all.test.mjs
 * @role Фикстуры отбора PR для авто-обновления: только open + auto-merge + behind.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { selectBehind } from './pr-update-all.mjs'

const pr = (number, over = {}) => ({
  number,
  auto_merge: { enabledAt: '2026-12-09T00:00:00Z' },
  mergeable_state: 'behind',
  head: { ref: `feat/x-${number}`, sha: `sha-${number}` },
  ...over,
})

test('selectBehind: берёт только auto-merge + behind с головой', () => {
  const picked = selectBehind([
    pr(1),
    pr(2, { auto_merge: null }),
    pr(3, { mergeable_state: 'clean' }),
    pr(4, { head: { ref: 'feat/x-4', sha: null } }),
    pr(5, { mergeable_state: 'dirty' }),
  ]).map((item) => item.number)
  assert.deepEqual(picked, [1])
})

test('selectBehind: пустой список и отсутствие PR не падают', () => {
  assert.deepEqual(selectBehind([]), [])
  assert.deepEqual(selectBehind(), [])
})
