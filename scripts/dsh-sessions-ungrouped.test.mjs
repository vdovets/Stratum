import test from 'node:test'
import assert from 'node:assert/strict'
import { selectUngrouped } from './dsh-sessions-ungrouped.mjs'

const item = (id, extra = {}) => ({ sessionId: id, updatedAt: 1000, running: false, origin: 'user', ...extra })

test('выбирает только сессии вне реестра и не трогает привязанные', () => {
  const items = [item('a'), item('b'), item('c')]
  const { rows, targets } = selectUngrouped({
    items, workspaces: [{ sessionIds: ['b'] }], archived: new Set(), folderAssignments: {}, current: '',
  })
  assert.deepEqual(rows.map(r => r.sessionId), ['a', 'c'])
  assert.deepEqual(targets.map(t => t.root), ['a', 'c'])
})

test('субагент-потомок идёт в линию корня', () => {
  const items = [item('root'), item('sub', { parentSessionId: 'root', origin: 'subagent' })]
  const { rows, targets } = selectUngrouped({
    items, workspaces: [], archived: new Set(), folderAssignments: {}, current: '',
  })
  assert.equal(rows.length, 1)
  assert.deepEqual(targets[0].family, ['root', 'sub'])
})

test('защищены работающие, текущая и в папке — вся линия', () => {
  const items = [
    item('run', { running: true }), item('run-sub', { parentSessionId: 'run', origin: 'subagent' }),
    item('cur'), item('fold'), item('ok'),
  ]
  const { targets, protectedRows } = selectUngrouped({
    items, workspaces: [], archived: new Set(),
    folderAssignments: { fold: 'f-1' }, current: 'cur',
  })
  assert.deepEqual(targets.map(t => t.root), ['ok'])
  assert.equal(protectedRows.find(r => r.root === 'run').reason, 'running')
})

test('защищены привязанный к workspace корень и недавние сессии', () => {
  const now = 20_000_000
  const items = [
    item('att'),
    item('recent', { updatedAt: now - 10 * 60 * 1000 }),
    item('old', { updatedAt: 100 }),
  ]
  const { targets, protectedRows } = selectUngrouped({
    items, workspaces: [{ sessionIds: ['att'] }], archived: new Set(),
    folderAssignments: {}, current: '', minAgeHours: 1, now,
  })
  assert.deepEqual(targets.map(t => t.root), ['old'])
  assert.equal(protectedRows.find(r => r.root === 'recent').reason, 'recent')
})

test('свежий субагент защищает старый корень от уборки', () => {
  const now = 20_000_000
  const items = [
    item('oldroot', { updatedAt: 100 }),
    item('fresh-sub', { parentSessionId: 'oldroot', origin: 'subagent', updatedAt: now - 10 * 60 * 1000 }),
  ]
  const { targets, protectedRows } = selectUngrouped({
    items, workspaces: [], archived: new Set(), folderAssignments: {}, current: '', minAgeHours: 1, now,
  })
  assert.deepEqual(targets, [])
  assert.equal(protectedRows.find(r => r.root === 'oldroot').reason, 'recent')
})
