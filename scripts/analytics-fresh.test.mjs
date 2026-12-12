import test from 'node:test'
import assert from 'node:assert/strict'
import { isFresh } from './analytics-fresh.mjs'

const now = new Date('2026-12-12T12:00:00Z')

test('isFresh: снимок часовой давности свежий', () => {
  assert.equal(isFresh({ generatedAt: '2026-12-12T11:00:00Z' }, { now }).fresh, true)
})

test('isFresh: старый снимок — отказ с причиной', () => {
  const result = isFresh({ generatedAt: '2026-12-09T11:00:00Z' }, { now })
  assert.equal(result.fresh, false)
  assert.match(result.reason, /старше/)
})

test('isFresh: нет даты — отказ', () => {
  assert.equal(isFresh({}, { now }).fresh, false)
})
