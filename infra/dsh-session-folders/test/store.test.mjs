import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyAction, emptyState, loadState, normalizeState, saveState } from '../store.js'

test('create folder and assign a session', () => {
  const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'Регламентные сессии' })
  assert.equal(created.ok, true)
  assert.equal(created.folder.workspaceId, 'ws-1')
  assert.equal(created.folder.name, 'Регламентные сессии')
  const assigned = applyAction(created.state, { action: 'assign', sessionId: 'session-a', folderId: created.folder.id })
  assert.equal(assigned.ok, true)
  assert.equal(assigned.state.assignments['session-a'], created.folder.id)
})

test('duplicate folder name in one workspace is refused', () => {
  const first = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'Тема' })
  const second = applyAction(first.state, { action: 'create-folder', workspaceId: 'ws-1', name: ' тема ' })
  assert.equal(second.ok, false)
  assert.match(second.error, /уже есть/)
})

test('same folder name in another workspace is allowed', () => {
  const first = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'Тема' })
  const second = applyAction(first.state, { action: 'create-folder', workspaceId: 'ws-2', name: 'Тема' })
  assert.equal(second.ok, true)
})

test('rename folder, refuse empty and duplicate names', () => {
  const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'A' })
  const renamed = applyAction(created.state, { action: 'rename-folder', folderId: created.folder.id, name: 'B' })
  assert.equal(renamed.ok, true)
  assert.equal(renamed.state.folders[0].name, 'B')
  assert.equal(applyAction(renamed.state, { action: 'rename-folder', folderId: created.folder.id, name: '  ' }).ok, false)
  const other = applyAction(renamed.state, { action: 'create-folder', workspaceId: 'ws-1', name: 'C' })
  assert.equal(applyAction(other.state, { action: 'rename-folder', folderId: other.folder.id, name: 'B' }).ok, false)
})

test('delete folder removes its assignments but keeps sessions', () => {
  const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'A' })
  const assigned = applyAction(created.state, { action: 'assign', sessionId: 'session-a', folderId: created.folder.id })
  const removed = applyAction(assigned.state, { action: 'delete-folder', folderId: created.folder.id })
  assert.equal(removed.ok, true)
  assert.equal(removed.state.folders.length, 0)
  assert.equal(removed.state.assignments['session-a'], undefined)
})

test('assign to unknown folder and empty session id are refused', () => {
  assert.equal(applyAction(emptyState(), { action: 'assign', sessionId: 'session-a', folderId: 'missing' }).ok, false)
  const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'A' })
  assert.equal(applyAction(created.state, { action: 'assign', sessionId: '', folderId: created.folder.id }).ok, false)
})

test('unassign frees the session', () => {
  const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'A' })
  const assigned = applyAction(created.state, { action: 'assign', sessionId: 'session-a', folderId: created.folder.id })
  const freed = applyAction(assigned.state, { action: 'unassign', sessionId: 'session-a' })
  assert.equal(freed.ok, true)
  assert.equal(freed.state.assignments['session-a'], undefined)
})

test('normalize drops broken rows and dangling assignments', () => {
  const state = normalizeState({
    folders: [
      { id: 'f1', workspaceId: 'ws-1', name: 'OK', createdAt: 1 },
      { id: 'f1', workspaceId: 'ws-1', name: 'dup', createdAt: 2 },
      { id: '', workspaceId: 'ws-1', name: 'bad', createdAt: 3 },
      { id: 'f2', workspaceId: '', name: 'bad', createdAt: 4 },
      { id: 'f3', workspaceId: 'ws-1', name: '   ', createdAt: 5 },
    ],
    assignments: { 'session-a': 'f1', 'session-b': 'missing', '': 'f1' },
  })
  assert.equal(state.folders.length, 1)
  assert.equal(state.folders[0].name, 'OK')
  assert.deepEqual(state.assignments, { 'session-a': 'f1' })
})

test('save/load roundtrip in a temp dir', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ssf-'))
  const file = join(dir, 'nested', 'store.json')
  try {
    const created = applyAction(emptyState(), { action: 'create-folder', workspaceId: 'ws-1', name: 'A' })
    const assigned = applyAction(created.state, { action: 'assign', sessionId: 's1', folderId: created.folder.id })
    saveState(file, assigned.state)
    const loaded = loadState(file)
    assert.deepEqual(loaded, assigned.state)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('unknown action is refused', () => {
  assert.equal(applyAction(emptyState(), { action: 'nope' }).ok, false)
})
