import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectUngrouped, parseArgs, buildBackup, restoreFromBackup } from './dsh-sessions-ungrouped.mjs'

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

test('--min-age-hours: опечатка — ошибка, а не 0', () => {
  assert.throws(() => parseArgs(['--status', '--min-age-hours', '24h']), /min-age-hours/)
  assert.throws(() => parseArgs(['--status', '--min-age-hours', '-1']), /min-age-hours/)
  assert.equal(parseArgs(['--status']).minAgeHours, 24)
  const guarded = parseArgs(['--delete', '--apply', '--allow-running', '--allow-recent'])
  assert.equal(guarded.allowRunning, true)
  assert.equal(guarded.allowRecent, true)
  assert.equal(parseArgs(['--delete']).allowRunning, false)
})

test('бэкап удаления: tar, projcache, storage и manifest проверены', () => {
  const root = mkdtempSync(join(tmpdir(), 'ungrouped-backup-'))
  try {
    const dshHome = join(root, 'dsh')
    mkdirSync(join(dshHome, 'sessions', 'bucket1', 's1'), { recursive: true })
    writeFileSync(join(dshHome, 'sessions', 'bucket1', 's1', 'meta.json'), '{}')
    mkdirSync(join(dshHome, 'storages', 'session_projcache', 'sessions'), { recursive: true })
    writeFileSync(join(dshHome, 'storages', 'session_projcache', 'sessions', 's1.json'), '{}')
    writeFileSync(join(dshHome, 'storages', 'workspace.json'), '{}')
    const selection = { targets: [{ root: 's1', family: ['s1'], title: '', updatedAt: 1, cwd: '', archived: false }], protectedRows: [] }
    const { backupDir, manifest } = buildBackup({ opts: { dshHome, root, session: 'cur' }, selection, snap: { archived: new Set() }, folderAssignments: {} })
    assert.equal(manifest.ids.length, 1)
    assert.ok(existsSync(join(backupDir, 'sessions.tar.gz')))
    assert.ok(existsSync(join(backupDir, 'projcache', 's1.json')))
    assert.ok(existsSync(join(backupDir, 'storage', 'workspace.json')))
    assert.equal(JSON.parse(readFileSync(join(backupDir, 'manifest.json'), 'utf8')).buckets.s1, 'bucket1')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('откат архивного прогона снимает метки archivedByRun и считает ошибки', async () => {
  const calls = []
  const api = {
    call: async (method, payload = {}) => {
      calls.push(method)
      const id = payload.request && payload.request.sessionId
      if (method === 'session/list') return { items: [{ sessionId: 'a' }, { sessionId: 'bad' }] }
      if (method === 'workspace/unarchiveSession' && id === 'bad') throw new Error('nope')
      return {}
    },
  }
  const root = mkdtempSync(join(tmpdir(), 'ungrouped-rollback-'))
  try {
    const backupDir = join(root, 'b')
    mkdirSync(backupDir)
    const manifest = { ids: ['a', 'bad'], archivedIds: [], archivedByRun: ['a', 'bad'], sessionsTar: 'sessions.tar.gz' }
    const r = await restoreFromBackup({ api, dshHome: join(root, 'dsh'), backupDir, manifest })
    assert.equal(r.unarchived, 1)
    assert.equal(r.unarchiveFailed, 1)
    assert.equal(r.missing, 0)
    assert.ok(calls.includes('workspace/unarchiveSession'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
