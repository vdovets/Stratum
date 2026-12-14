import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readIndex, readRuntime, describe, markdown, STALE_HOURS } from './memory-state.mjs'

/** Временный «репозиторий»: .cache/memory-index.json и var/state/memory.json. */
function fixture({ index = null, runtime = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'memory-state-'))
  mkdirSync(join(root, '.cache'), { recursive: true })
  mkdirSync(join(root, 'var', 'state'), { recursive: true })
  if (index) writeFileSync(join(root, '.cache', 'memory-index.json'), JSON.stringify(index))
  if (runtime) writeFileSync(join(root, 'var', 'state', 'memory.json'), JSON.stringify(runtime))
  return root
}

const goodIndex = {
  version: 3,
  model: 'bge-m3',
  builtAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  files: {
    'docs/a.md': { sha: '1', chunks: [{ line: 1, text: 'a' }, { line: 5, text: 'b' }] },
    'docs/b.md': { sha: '2', chunks: [{ line: 3, text: 'c' }] },
  },
}

test('readIndex: документы и фрагменты считаются по индексу', () => {
  const root = fixture({ index: goodIndex })
  const state = readIndex(root)
  assert.equal(state.files, 2)
  assert.equal(state.chunks, 3)
  assert.equal(state.model, 'bge-m3')
  assert.ok(state.ageHours >= 1.9 && state.ageHours <= 2.1, 'возраст считается от builtAt')
})

test('readIndex: индекса нет — null, describe говорит об этом словами', () => {
  const root = fixture({})
  assert.equal(readIndex(root), null)
  assert.match(describe(null), /индекс не собран/)
  assert.match(markdown(null), /не собран/)
})

test('describe и markdown: числа от состояния, а не из текста', () => {
  const root = fixture({ index: goodIndex, runtime: { container: 'memory-index', code: 0, durationSec: 1521, finishedAt: '2026-12-14T00:32:05Z' } })
  const state = readIndex(root)
  const runtime = readRuntime(root)
  const line = describe(state, runtime)
  assert.match(line, /документов 2/)
  assert.match(line, /фрагментов 3/)
  assert.match(line, /последний прогон таймера: код 0, 1521 с/)
  const table = markdown(state, runtime)
  assert.match(table, /\| Документов в индексе \| 2 \|/)
  assert.match(table, /\| Фрагментов \| 3 \|/)
  assert.match(table, /\| Последний прогон таймера \| код 0, 1521 с/)
})

test('readRuntime: файла нет — null, битый JSON — тоже null (не падаем)', () => {
  const root = fixture({})
  assert.equal(readRuntime(root), null)
  writeFileSync(join(root, 'var', 'state', 'memory.json'), '{битый')
  assert.equal(readRuntime(root), null)
})

test('порог свежести один и публичный', () => {
  assert.equal(STALE_HOURS, 24)
  const stale = { ...goodIndex, builtAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString() }
  const state = readIndex(fixture({ index: stale }))
  assert.ok(state.ageHours > STALE_HOURS, '30 часов — уже старый индекс')
})
