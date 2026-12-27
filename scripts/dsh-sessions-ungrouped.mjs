#!/usr/bin/env node
/**
 * @file scripts/dsh-sessions-ungrouped.mjs
 * @role Уборка сессий раздела «Разгруппировано» DSH (вне реестра workspace): статус, архив, удаление с бэкапом и откатом.
 * @usage node scripts/dsh-sessions-ungrouped.mjs --status|--archive|--delete [--apply]
 *        [--min-age-hours 24] [--dsh-home <dir>] [--session <id>] [--root <dir>] [--rollback <backup-dir>] [--verbose]
 * @exports selectUngrouped, findSessionDirs, parseArgs, buildBackup, restoreFromBackup
 * @invariants Не трогает текущую сессию, работающие сессии и их потомков,
 *       сессии в папках session-folders и привязанные к workspace; без --apply
 *       ничего не меняет; перед изменением — бэкап и его проверка; при сбое
 *       удаления — автоматический откат из бэкапа.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, cpSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { dshClient, dshSnapshot } from './lib/dsh-api.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')

/**
 * Отбор сессий «Разгруппировано». Чистая функция для тестов.
 * Строка списка — верхнеуровневая сессия без родителя (origin не subagent),
 * не входящая ни в один workspace и не спрятанная в папку session-folders.
 * В работу попадает вся её линия (сама сессия и все потомки-субагенты),
 * кроме линий с защищённым участником (текущая/работающая/привязанная/папка).
 * @param {object} input
 * @param {Array<object>} input.items элементы session/list
 * @param {Array<object>} input.workspaces из snapshot: [{sessionIds}]
 * @param {Set<string>} input.archived архивные id
 * @param {object} [input.folderAssignments] sessionId -> folderId
 * @param {string} [input.current] id текущей сессии
 * @param {number} [input.minAgeHours] не трогать сессии, обновлённые за последние N часов
 * @param {number} [input.now] текущее время (мс), для тестов
 */
export function selectUngrouped({ items, workspaces, archived, folderAssignments = {}, current = '', minAgeHours = 0, now = Date.now() }) {
  const recentCutoff = minAgeHours > 0 ? now - minAgeHours * 3600 * 1000 : Infinity
  const attached = new Set((workspaces || []).flatMap(w => w.sessionIds || []))
  const folderAssigned = new Set(Object.keys(folderAssignments || {}))
  const byId = new Map(items.map(s => [s.sessionId, s]))
  const children = new Map()
  for (const s of items) {
    const p = s.parentSessionId
    if (p && byId.has(p)) {
      if (!children.has(p)) children.set(p, [])
      children.get(p).push(s.sessionId)
    }
  }
  const rows = items.filter(s => !s.parentSessionId && s.origin !== 'subagent'
    && !attached.has(s.sessionId) && !folderAssigned.has(s.sessionId))
  const familyOf = (id) => {
    const out = []
    const q = [id]
    const seen = new Set()
    while (q.length) {
      const x = q.shift()
      if (seen.has(x)) continue
      seen.add(x)
      out.push(x)
      for (const c of children.get(x) || []) q.push(c)
    }
    return out
  }
  const targets = []
  const protectedRows = []
  for (const r of rows) {
    const family = familyOf(r.sessionId)
    let reason = null
    for (const id of family) {
      const s = byId.get(id)
      if (id === current) { reason = 'current'; break }
      if (s && s.running) { reason = 'running'; break }
      if (s && Number(s.updatedAt) > recentCutoff) { reason = 'recent'; break }
      if (attached.has(id)) { reason = 'attached'; break }
      if (folderAssigned.has(id)) { reason = 'folder'; break }
    }
    const entry = {
      root: r.sessionId,
      title: (r.projections && r.projections.values && r.projections.values.title) || '',
      updatedAt: Number(r.updatedAt) || 0,
      cwd: r.cwd || '',
      archived: archived.has(r.sessionId),
      family,
    }
    if (reason) protectedRows.push({ ...entry, reason })
    else targets.push(entry)
  }
  return { rows, targets, protectedRows }
}

/** Найти каталоги сессий по бакетам: id -> {bucket, dir}. */
export function findSessionDirs(sessionsDir, ids) {
  const wanted = new Set(ids)
  const map = new Map()
  if (!existsSync(sessionsDir)) return map
  for (const bucket of readdirSync(sessionsDir)) {
    const bdir = join(sessionsDir, bucket)
    let entries
    try { entries = readdirSync(bdir, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      if (!e.isDirectory() || !wanted.has(e.name)) continue
      map.set(e.name, { bucket, dir: join(bdir, e.name) })
    }
  }
  return map
}

function stampNow(d = new Date()) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
}

function dirBytes(dir) {
  let total = 0
  try {
    for (const f of readdirSync(dir)) {
      try { total += statSync(join(dir, f)).size } catch { /* файл исчез */ }
    }
  } catch { /* нет каталога */ }
  return total
}

export function parseArgs(argv) {
  const opts = {
    mode: 'status', apply: false, verbose: false, allowRunning: false, allowRecent: false,
    dshHome: process.env.DSH_HOME || join(homedir(), '.dsh'),
    session: process.env.DSH_SESSION_ID || '',
    rollback: null, root: REPO, minAgeHours: 24,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => {
      const v = argv[i + 1]
      if (v === undefined) throw new Error(`нет значения для ${a}`)
      i += 1
      return v
    }
    if (a === '--status') opts.mode = 'status'
    else if (a === '--archive') opts.mode = 'archive'
    else if (a === '--delete') opts.mode = 'delete'
    else if (a === '--apply') opts.apply = true
    else if (a === '--allow-running') opts.allowRunning = true
    else if (a === '--allow-recent') opts.allowRecent = true
    else if (a === '--verbose') opts.verbose = true
    else if (a === '--dsh-home') opts.dshHome = resolve(next())
    else if (a === '--session') opts.session = next()
    else if (a === '--min-age-hours') {
      const raw = next()
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0) throw new Error(`неверное значение --min-age-hours: ${raw}`)
      opts.minAgeHours = n
    }
    else if (a === '--rollback') { opts.mode = 'rollback'; opts.rollback = resolve(next()) }
    else if (a === '--root') opts.root = resolve(next())
    else if (a === '--help' || a === '-h') opts.help = true
    else throw new Error(`неизвестный аргумент: ${a}`)
  }
  return opts
}

async function loadState({ api, dshHome, current, minAgeHours = 0 }) {
  const list = await api.call('session/list', { _request: {} })
  const items = list.items || []
  const snap = await dshSnapshot(api)
  const foldersFile = join(dshHome, 'storages', 'session-folders.json')
  let folderAssignments = {}
  if (existsSync(foldersFile)) {
    let parsed
    try { parsed = JSON.parse(readFileSync(foldersFile, 'utf8')) } catch (e) {
      throw new Error(`session-folders.json не читается: ${String(e && e.message || e).slice(0, 160)}`)
    }
    if (!parsed || typeof parsed.assignments !== 'object' || parsed.assignments === null) throw new Error('session-folders.json: нет объекта assignments')
    folderAssignments = parsed.assignments
  }
  const selection = selectUngrouped({
    items, workspaces: snap.workspaces, archived: snap.archived,
    folderAssignments, current, minAgeHours,
  })
  return { items, snap, folderAssignments, selection }
}

function describe({ selection, items, archived }) {
  const byId = new Map(items.map(s => [s.sessionId, s]))
  const roots = selection.rows
  const visible = roots.filter(r => !archived.has(r.sessionId)).length
  const archivedRoots = roots.length - visible
  const ids = selection.targets.flatMap(t => t.family)
  const uniqueIds = [...new Set(ids)]
  const reasons = {}
  for (const r of selection.protectedRows) reasons[r.reason] = (reasons[r.reason] || 0) + 1
  return { rows: roots.length, visible, archivedRoots, protected: selection.protectedRows.length, reasons, targetFamilies: selection.targets.length, targetIds: uniqueIds.length }
}

function backupSmall({ backupDir, dshHome }) {
  mkdirSync(join(backupDir, 'storage'), { recursive: true })
  for (const name of ['workspace.json', 'session-folders.json']) {
    const src = join(dshHome, 'storages', name)
    if (!existsSync(src)) continue
    const dest = join(backupDir, 'storage', name)
    cpSync(src, dest)
    if (!existsSync(dest) || statSync(dest).size !== statSync(src).size) {
      throw new Error(`бэкап storage/${name} неполный`)
    }
  }
}

async function doArchive(opts) {
  const { api } = await dshClient()
  const { items, snap, folderAssignments, selection } = await loadState({ api, dshHome: opts.dshHome, current: opts.session, minAgeHours: opts.minAgeHours })
  const info = describe({ selection, items, archived: snap.archived })
  const ids = [...new Set(selection.targets.flatMap(t => t.family))].filter(id => !snap.archived.has(id))
  if (!opts.apply) {
    console.log(JSON.stringify({ mode: 'archive', dryRun: true, ...info, toArchive: ids.length, sample: selection.targets.slice(0, 5).map(t => ({ id: t.root, title: t.title })) }, null, 2))
    return 0
  }
  const backupDir = opts.backupDir || join(opts.root, 'inbox', 'backups', `${stampNow()}-dsh-sessions-ungrouped-archive`)
  backupSmall({ backupDir, dshHome: opts.dshHome })
  writeFileSync(join(backupDir, 'manifest.json'), JSON.stringify({ version: 1, at: new Date().toISOString(), mode: 'archive', current: opts.session, ids, archivedIds: [], archivedByRun: ids, folderAssignments: Object.fromEntries(Object.entries(folderAssignments).filter(([id]) => ids.includes(id))) }, null, 2))
  let ok = 0
  const fails = []
  const newly = []
  for (const id of ids) {
    try {
      await api.call('workspace/archiveSession', { request: { sessionId: id, stopActivity: false } })
      ok += 1
      newly.push(id)
    } catch (e) {
      fails.push({ id, error: String(e && e.message || e).slice(0, 160) })
    }
  }
  const after = await dshSnapshot(api)
  const left = ids.filter(id => !after.archived.has(id))
  const result = { mode: 'archive', applied: true, attempted: ids.length, archived: ok, failed: fails.length, remaining: left.length, fails: fails.slice(0, 10), backup: backupDir }
  console.log(JSON.stringify(result, null, 2))
  // откат при частичном сбое: вернуть только что заархивированные
  if (fails.length) {
    const undoFails = []
    for (const id of newly) {
      try { await api.call('workspace/unarchiveSession', { request: { sessionId: id } }) } catch { undoFails.push(id) }
    }
    console.error(undoFails.length
      ? `archive: сбой; откат неполный: ${undoFails.length} из ${newly.length} не разархивировано`
      : `archive: сбой — новые архивные метки откатаны (${newly.length})`)
    return 1
  }
  return 0
}

export function buildBackup({ opts, selection, snap, folderAssignments }) {
  const dshHome = opts.dshHome
  const sessionsDir = join(dshHome, 'sessions')
  const projDir = join(dshHome, 'storages', 'session_projcache', 'sessions')
  const ids = [...new Set(selection.targets.flatMap(t => t.family))]
  const dirs = findSessionDirs(sessionsDir, ids)
  const missing = ids.filter(id => !dirs.has(id))
  const backupDir = opts.backupDir || join(opts.root, 'inbox', 'backups', `${stampNow()}-dsh-sessions-ungrouped`)
  mkdirSync(backupDir, { recursive: true })
  const buckets = {}
  const rel = []
  let bytes = 0
  for (const id of ids) {
    const d = dirs.get(id)
    if (!d) continue
    buckets[id] = d.bucket
    rel.push(`./${d.bucket}/${id}`)
    bytes += dirBytes(d.dir)
  }
  const listFile = join(backupDir, 'sessions.list')
  writeFileSync(listFile, rel.join('\n') + (rel.length ? '\n' : ''))
  const tarPath = join(backupDir, 'sessions.tar.gz')
  const tar = spawnSync('tar', ['-czf', tarPath, '-C', sessionsDir, '-T', listFile], { encoding: 'utf8' })
  if (tar.status !== 0) throw new Error(`tar: ${String(tar.stderr || tar.error || '').slice(0, 300)}`)
  const listOut = spawnSync('tar', ['-tzf', tarPath], { encoding: 'utf8' })
  if (listOut.status !== 0) throw new Error(`tar -t: ${String(listOut.stderr || '').slice(0, 300)}`)
  const inTar = new Set(String(listOut.stdout).split('\n').filter(Boolean).map(x => x.replace(/^\.\//, '')))
  const missingInTar = []
  for (const r of rel) {
    const key = r.replace(/^\.\//, '')
    if (![...inTar].some(x => x === key || x.startsWith(key + '/'))) missingInTar.push(key)
  }
  if (missingInTar.length) throw new Error(`бэкап неполный: нет ${missingInTar.length} каталогов, напр. ${missingInTar.slice(0, 3).join(', ')}`)
  // projcache
  const projBackup = join(backupDir, 'projcache')
  mkdirSync(projBackup, { recursive: true })
  const projFiles = []
  for (const id of ids) {
    const f = join(projDir, `${id}.json`)
    if (existsSync(f)) {
      cpSync(f, join(projBackup, `${id}.json`))
      projFiles.push(`${id}.json`)
    }
  }
  backupSmall({ backupDir, dshHome })
  const manifest = {
    version: 1,
    at: new Date().toISOString(),
    mode: 'delete',
    current: opts.session,
    dshHome,
    ids,
    buckets,
    missingDirs: missing,
    archivedIds: ids.filter(id => snap.archived.has(id)),
    folderAssignments: Object.fromEntries(Object.entries(folderAssignments).filter(([id]) => ids.includes(id))),
    sessionsTar: 'sessions.tar.gz',
    projFiles,
    bytes,
    targets: selection.targets.map(t => ({ root: t.root, title: t.title, archived: t.archived, updatedAt: t.updatedAt, cwd: t.cwd, family: t.family })),
  }
  writeFileSync(join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  return { backupDir, manifest }
}

export async function restoreFromBackup({ api, dshHome, backupDir, manifest }) {
  const sessionsDir = join(dshHome, 'sessions')
  mkdirSync(sessionsDir, { recursive: true })
  const tarPath = join(backupDir, manifest.sessionsTar || 'sessions.tar.gz')
  if (existsSync(tarPath)) {
    // Распаковка во временный каталог и копирование поверх: tar поверх
    // существующих каталогов падал с «File exists» и откат не доходил.
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-sessions-restore-'))
    try {
      const r = spawnSync('tar', ['-xzf', tarPath, '-C', tmp], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`rollback tar: ${String(r.stderr || '').slice(0, 300)}`)
      for (const bucket of readdirSync(tmp)) {
        const bdir = join(tmp, bucket)
        for (const id of readdirSync(bdir)) {
          cpSync(join(bdir, id), join(sessionsDir, bucket, id), { recursive: true, force: true })
        }
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  const projDir = join(dshHome, 'storages', 'session_projcache', 'sessions')
  const projBackup = join(backupDir, 'projcache')
  if (existsSync(projBackup)) {
    mkdirSync(projDir, { recursive: true })
    cpSync(projBackup, projDir, { recursive: true })
  }
  const rearchived = []
  const rearchiveFailed = []
  for (const id of manifest.archivedIds || []) {
    try {
      await api.call('workspace/archiveSession', { request: { sessionId: id, stopActivity: false } })
      rearchived.push(id)
    } catch { rearchiveFailed.push(id) }
  }
  const unarchived = []
  const unarchiveFailed = []
  for (const id of manifest.archivedByRun || []) {
    if ((manifest.archivedIds || []).includes(id)) continue
    try {
      await api.call('workspace/unarchiveSession', { request: { sessionId: id } })
      unarchived.push(id)
    } catch { unarchiveFailed.push(id) }
  }
  const after = await api.call('session/list', { _request: {} })
  const present = new Set((after.items || []).map(s => s.sessionId))
  const lost = (manifest.ids || []).filter(id => !present.has(id))
  return { restored: (manifest.ids || []).length - lost.length, missing: lost.length, rearchived: rearchived.length, rearchiveFailed: rearchiveFailed.length, unarchived: unarchived.length, unarchiveFailed: unarchiveFailed.length }
}

async function doDelete(opts) {
  const { api } = await dshClient()
  const { items, snap, folderAssignments, selection } = await loadState({ api, dshHome: opts.dshHome, current: opts.session, minAgeHours: opts.minAgeHours })
  const info = describe({ selection, items, archived: snap.archived })
  const sessionsDir = join(opts.dshHome, 'sessions')
  const ids = [...new Set(selection.targets.flatMap(t => t.family))]
  if (!opts.apply) {
    const dirs = findSessionDirs(sessionsDir, ids)
    let bytes = 0
    for (const d of dirs.values()) bytes += dirBytes(d.dir)
    console.log(JSON.stringify({ mode: 'delete', dryRun: true, ...info, toDelete: ids.length, dirsFound: dirs.size, bytes, targets: selection.targets.map(t => ({ root: t.root, title: t.title, archived: t.archived })).slice(0, 30), protectedRows: selection.protectedRows.map(r => ({ root: r.root, title: r.title, reason: r.reason })) }, null, 2))
    return 0
  }
  // Удаление каталогов при работающем DSH оставляет «призраков» в памяти хоста
  // (в списке остаются записи без файлов до рестарта); это должно быть осознанным.
  if (!opts.allowRunning) throw new Error('удаление при работающем DSH оставляет призраков до рестарта; остановите DSH или добавьте --allow-running осознанно')
  if (opts.minAgeHours < 24 && !opts.allowRecent) throw new Error('защита недавних сессий: --min-age-hours меньше 24 требует --allow-recent')
  // защита: цели не должны быть в workspace/folder
  const attached = new Set(snap.workspaces.flatMap(w => w.sessionIds))
  for (const id of ids) {
    if (attached.has(id)) throw new Error(`цель привязана к workspace: ${id}`)
    if (folderAssignments[id]) throw new Error(`цель в папке session-folders: ${id}`)
  }
  const { backupDir, manifest } = buildBackup({ opts, selection, snap, folderAssignments })
  console.log(`backup: ${backupDir} (${ids.length} сессий, ${(manifest.bytes / 1048576).toFixed(1)} MB)`)
  const fresh = await loadState({ api, dshHome: opts.dshHome, current: opts.session, minAgeHours: opts.minAgeHours })
  const stillTargets = new Set(fresh.selection.targets.flatMap(t => t.family))
  const blocked = ids.filter(id => !stillTargets.has(id))
  if (blocked.length) throw new Error(`защита: ${blocked.length} сессий стали защищёнными во время бэкапа (${blocked.slice(0, 3).join(', ')})`)
  const projDir = join(opts.dshHome, 'storages', 'session_projcache', 'sessions')
  let step = 'unarchive'
  try {
    for (const id of manifest.archivedIds) {
      await api.call('workspace/unarchiveSession', { request: { sessionId: id } })
    }
    step = 'delete-dirs'
    let removed = 0
    for (const id of ids) {
      const bucket = manifest.buckets[id]
      if (!bucket) continue
      const dir = join(sessionsDir, bucket, id)
      if (existsSync(dir)) { rmSync(dir, { recursive: true, force: true }); removed += 1 }
    }
    step = 'projcache'
    let projRemoved = 0
    for (const id of ids) {
      const f = join(projDir, `${id}.json`)
      if (existsSync(f)) { rmSync(f, { force: true }); projRemoved += 1 }
    }
    step = 'verify'
    const after = await api.call('session/list', { _request: {} })
    const left = new Set((after.items || []).map(s => s.sessionId))
    const remaining = ids.filter(id => left.has(id))
    // Сессии, ещё занятые процессом DSH (в памяти хоста), из списка
    // не исчезают до рестарта — прячем их в архив, чтобы не мешали в разделе.
    let archivedLive = 0
    const liveFails = []
    for (const id of remaining) {
      try {
        await api.call('workspace/archiveSession', { request: { sessionId: id, stopActivity: false } })
        archivedLive += 1
      } catch (e) {
        liveFails.push({ id, error: String(e && e.message || e).slice(0, 120) })
      }
    }
    manifest.archivedByRun = remaining.filter(id => !manifest.archivedIds.includes(id))
    writeFileSync(join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
    const result = {
      mode: 'delete', applied: true, deleted: removed, projRemoved, totalIds: ids.length,
      removedFromList: ids.length - remaining.length, liveInHost: remaining.length,
      archivedLive, liveFailures: liveFails.length,
      note: 'сессии, ещё живые в памяти DSH, скрыты в архиве и исчезнут из списка после рестарта DSH',
      backup: backupDir,
    }
    if (liveFails.length) {
      throw new Error(`не удалось скрыть живые сессии: ${liveFails.length} (${liveFails.slice(0, 3).map(f => f.id).join(', ')})`)
    }
    console.log(JSON.stringify(result, null, 2))
    return 0
  } catch (e) {
    console.error(`delete: сбой на шаге ${step}: ${String(e && e.message || e).slice(0, 300)} — откат из бэкапа`)
    try {
      const r = await restoreFromBackup({ api, dshHome: opts.dshHome, backupDir, manifest })
      console.error(`rollback: ${JSON.stringify(r)}`)
    } catch (re) {
      console.error(`rollback не удался: ${String(re && re.message || re).slice(0, 300)}; бэкап: ${backupDir}`)
    }
    return 1
  }
}

async function doRollback(opts) {
  const backupDir = opts.rollback
  const manifestFile = join(backupDir, 'manifest.json')
  if (!existsSync(manifestFile)) throw new Error(`нет manifest.json в ${backupDir}`)
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
  if (!opts.apply) {
    console.log(JSON.stringify({ mode: 'rollback', dryRun: true, backupDir, ids: (manifest.ids || []).length, archivedIds: (manifest.archivedIds || []).length, archivedByRun: (manifest.archivedByRun || []).length }, null, 2))
    return 0
  }
  const { api } = await dshClient()
  const r = await restoreFromBackup({ api, dshHome: manifest.dshHome || opts.dshHome, backupDir, manifest })
  console.log(JSON.stringify({ mode: 'rollback', applied: true, backupDir, ...r }, null, 2))
  return (r.missing || r.rearchiveFailed || r.unarchiveFailed) ? 1 : 0
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('usage: node scripts/dsh-sessions-ungrouped.mjs --status|--archive|--delete [--apply] [--min-age-hours 24] [--dsh-home <dir>] [--session <id>] [--root <dir>] [--rollback <backup>] [--verbose]')
    return 0
  }
  if (opts.mode === 'rollback') return doRollback(opts)
  if (opts.mode === 'archive') return doArchive(opts)
  if (opts.mode === 'delete') return doDelete(opts)
  const { api } = await dshClient()
  const { items, snap, folderAssignments, selection } = await loadState({ api, dshHome: opts.dshHome, current: opts.session, minAgeHours: opts.minAgeHours })
  const info = describe({ selection, items, archived: snap.archived })
  const sessionsDir = join(opts.dshHome, 'sessions')
  const ids = [...new Set(selection.targets.flatMap(t => t.family))]
  const dirs = findSessionDirs(sessionsDir, ids)
  let bytes = 0
  for (const d of dirs.values()) bytes += dirBytes(d.dir)
  const out = { mode: 'status', ...info, targetDirs: dirs.size, targetBytes: bytes, ...(opts.verbose ? {
    targets: selection.targets.map(t => ({ root: t.root, title: t.title, archived: t.archived, updatedAt: new Date(t.updatedAt).toISOString(), family: t.family.length })),
    protectedRows: selection.protectedRows.map(r => ({ root: r.root, title: r.title, reason: r.reason })),
  } : {}) }
  console.log(JSON.stringify(out, null, 2))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => {
    process.exitCode = code
  }).catch((e) => {
    console.error(String(e && e.stack || e))
    process.exitCode = 1
  })
}
