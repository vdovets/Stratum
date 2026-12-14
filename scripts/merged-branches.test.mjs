import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeMap, parseClosedPrs } from './merged-branches.mjs'

const pr = (branch, merged) => ({ head: { ref: branch }, merged_at: merged ? '2026-12-14T00:00:00Z' : null })

test('влитость по PR: squash-мерж виден, закрытие без мержа — нет', () => {
  const map = mergeMap([pr('fix/a', true), pr('fix/b', false), pr('', true), null])
  assert.equal(map.get('fix/a'), 'merged')
  assert.equal(map.get('fix/b'), 'closed', 'закрытый без мержа — не повод удалять')
  assert.equal(map.size, 2, 'пустые и мусорные элементы пропускаются')
})

test('мерж важнее закрытия в той же ветке', () => {
  const map = mergeMap([pr('fix/c', false), pr('fix/c', true)])
  assert.equal(map.get('fix/c'), 'merged')
  const reversed = mergeMap([pr('fix/c', true), pr('fix/c', false)])
  assert.equal(reversed.get('fix/c'), 'merged', 'порядок страниц не важен')
})

test('ответ GitHub разбирается и как массив, и как объект, и как мусор', () => {
  assert.equal(parseClosedPrs([pr('x', true)]).length, 1)
  assert.equal(parseClosedPrs({ items: [pr('y', true)] }).length, 1)
  assert.deepEqual(parseClosedPrs({ message: 'Bad credentials' }), [])
  assert.deepEqual(parseClosedPrs(null), [])
})
