#!/usr/bin/env node
/**
 * @file scripts/dsh-sessions-repair.mjs
 * @role Одноразовый ремонт реестра DSH: привязать сессии-«итог» и blank к /workspace,
 *       снять назначения папок у сессий вне реестра, вычистить мёртвые archivedSessionIds.
 *
 * Почему отдельный скрипт и почему правка только при остановленном DSH:
 * `workspace.json` держится хостом DSH в памяти; правка файла при работающем хосте
 * будет перезаписана следующим же изменением (и даст рассинхрон). Поэтому скрипт
 * запускается из entrypoint контейнера до старта `dsh` (hook удаляется сам):
 * остановленный DSH → согласованный бэкап → dry-run план → атомарная правка →
 * проверка → старт DSH.
 *
 * Сессии считаются принадлежащими рабочему пространству только по его записи
 * (`tables.workspaces[*].sessionIds`), cwd — лишь валидатор заголовка лога.
 *
 * Запуск:
 *   node scripts/dsh-sessions-repair.mjs [--dry-run] [--dsh-home /root/.dsh]
 *   node scripts/dsh-sessions-repair.mjs --apply [--startup] [--root /workspace]
 *   node scripts/dsh-sessions-repair.mjs --rollback <backup-dir>
 */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { spawn } from 'node:child_process'
import { zstdDecompressSync } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')

/** Сессии, которые пора положить в /workspace (созданы правилом (архив) без workspaceId). */
export const ATTACH_IDS = [
  'session-8c611378-089f-4bb9-b0de-00ff429dc36a',
  'session-67213b7b-d460-48f4-bf1e-f042b432fbd7',
]
/** Сессии, назначенные в папки, но не числящиеся в рабочем пространстве. */
export const UNASSIGN_IDS = [
  'session-67213b7b-d460-48f4-bf1e-f042b432fbd7',
  'session-9953607f-feea-41cb-bef3-d31f18ec3d97',
  'session-1c357003-b689-48af-8a2b-1e8df37383f8',
]
export const TARGET_PATH = '/workspace'
const LOG_FILES = ['session.v4.jsonl.zstd', 'session.v4.jsonl']

function parseJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function stampNow(d = new Date()) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
}

/** Найти каталог сессии (по id или без префикса `session-`) и её лог. */
export function findSessionLog(sessionsDir, sessionId) {
  if (!existsSync(sessionsDir)) return undefined
  const bare = sessionId.startsWith('session-') ? sessionId.slice('session-'.length) : sessionId
  const candidates = [...new Set([sessionId, bare])]
  for (const bucket of readdirSync(sessionsDir)) {
    const bucketDir = join(sessionsDir, bucket)
    let entries = []
    try { entries = readdirSync(bucketDir) } catch { continue }
    for (const name of entries) {
      if (!candidates.includes(name)) continue
      const dir = join(bucketDir, name)
      for (const log of LOG_FILES) {
        const file = join(dir, log)
        if (existsSync(file) && statSync(file).isFile()) return { bucket, dir, file }
      }
    }
  }
  return undefined
}

/** cwd из заголовка лога — для проверки, что attachSession его примет. */
export function headerCwd(logFile) {
  let text
  try {
    const raw = readFileSync(logFile)
    text = logFile.endsWith('.zstd') ? zstdDecompressSync(raw).toString('utf8') : raw.toString('utf8')
  } catch { return '' }
  const first = text.split('\n')[0] || ''
  try { return String(JSON.parse(first).cwd || '') } catch { return '' }
}

function workspaceKeyByPath(workspace, path) {
  for (const [id, row] of Object.entries(workspace.tables?.workspaces || {})) {
    if (row && row.path === path) return id
  }
  return undefined
}

/** План ремонта, только чтение файлов. */
export function planRepair({ dshHome = join(homedir(), '.dsh'), targetPath = TARGET_PATH } = {}) {
  const workspaceFile = join(dshHome, 'storages', 'workspace.json')
  const foldersFile = join(dshHome, 'storages', 'session-folders.json')
  const sessionsDir = join(dshHome, 'sessions')
  const workspace = parseJson(workspaceFile)
  const folders = existsSync(foldersFile) ? parseJson(foldersFile) : { version: 1, folders: [], assignments: {} }
  const workspaceId = workspaceKeyByPath(workspace, targetPath)
  if (!workspaceId) throw new Error(`в workspace.json нет рабочего пространства с путём ${targetPath}`)
  const target = workspace.tables.workspaces[workspaceId]
  const errors = []
  const attach = []
  const presentIds = new Set()
  for (const id of ATTACH_IDS) {
    const log = findSessionLog(sessionsDir, id)
    if (!log) { errors.push(`${id}: нет каталога/лога сессии`); continue }
    const cwd = headerCwd(log.file)
    if (cwd !== targetPath) { errors.push(`${id}: cwd=${cwd || '(нет)'} не равен ${targetPath}`); continue }
    const holders = Object.entries(workspace.tables.workspaces)
      .filter(([, row]) => Array.isArray(row?.sessionIds) && row.sessionIds.includes(id))
      .map(([wk]) => wk)
    if (holders.length > 0 && !(holders.length === 1 && holders[0] === workspaceId)) {
      errors.push(`${id}: уже привязана к другому workspace: ${holders.join(', ')}`)
      continue
    }
    if (!presentIds.has(id)) {
      presentIds.add(id)
      attach.push({ id, bucket: log.bucket, cwd })
    }
  }
  const archived = Array.isArray(workspace.global?.archivedSessionIds) ? workspace.global.archivedSessionIds : []
  const deadArchived = []
  const keptArchived = []
  for (const id of archived) {
    const log = findSessionLog(sessionsDir, id)
    if (log) keptArchived.push(id)
    else deadArchived.push(id)
  }
  const assignments = folders.assignments && typeof folders.assignments === 'object' ? folders.assignments : {}
  const unassign = UNASSIGN_IDS.filter((id) => Object.prototype.hasOwnProperty.call(assignments, id))
  return {
    workspaceFile, foldersFile, sessionsDir, workspaceId, targetPath,
    workspace, folders, attach, errors, deadArchived, keptArchived, unassign,
    beforeSessionIds: Array.isArray(target.sessionIds) ? [...target.sessionIds] : [],
    counts: {
      workspaceSessions: target.sessionIds?.length || 0,
      archived: archived.length,
      archivedDead: deadArchived.length,
      folderAssignments: Object.keys(assignments).length,
    },
  }
}

function atomicWriteJson(file, value) {
  const dir = dirname(file)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `.${file.split('/').pop()}.repair-${process.pid}.tmp`)
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  renameSync(tmp, file)
  parseJson(file)
}

/** Применить план: бэкап → правка файлов → проверка. */
export function applyRepair(plan, { backupRoot = join(REPO, 'inbox', 'backups'), now = new Date() } = {}) {
  const backupDir = join(backupRoot, `${stampNow(now)}-dsh-sessions-repair`)
  const storageBackup = join(backupDir, 'storage')
  mkdirSync(storageBackup, { recursive: true })
  const files = [plan.workspaceFile, plan.foldersFile].filter((f) => existsSync(f))
  for (const file of files) cpSync(file, join(storageBackup, file.split('/').pop()))
  const manifest = {
    version: 1,
    at: now.toISOString(),
    workspaceFile: plan.workspaceFile,
    foldersFile: plan.foldersFile,
    backupHashes: Object.fromEntries(files.map((f) => [f, sha256(f)])),
    attach: plan.attach.map((x) => x.id),
    unassign: plan.unassign,
    deadArchived: plan.deadArchived,
  }
  writeFileSync(join(backupDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  // Проверка бэкапа: каждый файл парсится из копии.
  for (const file of files) {
    parseJson(join(storageBackup, file.split('/').pop()))
    if (sha256(join(storageBackup, file.split('/').pop())) !== manifest.backupHashes[file]) throw new Error(`бэкап не сошёлся по хэшу: ${file}`)
  }
  if (plan.errors.length) throw new Error(`план невалиден: ${plan.errors.join('; ')}`)

  const ws = JSON.parse(JSON.stringify(plan.workspace))
  const target = ws.tables.workspaces[plan.workspaceId]
  const existing = Array.isArray(target.sessionIds) ? target.sessionIds : []
  const addIds = plan.attach.map((x) => x.id).filter((id) => !existing.includes(id))
  target.sessionIds = [...addIds, ...existing.filter((id) => !addIds.includes(id))]
  ws.global.archivedSessionIds = (ws.global.archivedSessionIds || []).filter((id) => !plan.deadArchived.includes(id))
  atomicWriteJson(plan.workspaceFile, ws)

  if (existsSync(plan.foldersFile)) {
    const f = JSON.parse(JSON.stringify(plan.folders))
    for (const id of plan.unassign) delete f.assignments[id]
    atomicWriteJson(plan.foldersFile, f)
  }

  // Пост-проверка: считаем, что добавили/удалили, и все ли id остались на месте.
  const afterWs = parseJson(plan.workspaceFile)
  const afterFolders = existsSync(plan.foldersFile) ? parseJson(plan.foldersFile) : { assignments: {} }
  const targetAfter = afterWs.tables.workspaces[plan.workspaceId]
  const checks = {
    attached: plan.attach.every((x) => targetAfter.sessionIds.includes(x.id)),
    oldSessionsKept: plan.beforeSessionIds.every((id) => targetAfter.sessionIds.includes(id)),
    archivedBefore: (plan.workspace.global?.archivedSessionIds || []).length,
    archivedAfter: afterWs.global.archivedSessionIds.length,
    deadArchivedLeft: plan.deadArchived.filter((id) => afterWs.global.archivedSessionIds.includes(id)).length,
    unassignedLeft: plan.unassign.filter((id) => Object.prototype.hasOwnProperty.call(afterFolders.assignments || {}, id)).length,
  }
  if (!checks.attached || !checks.oldSessionsKept || checks.deadArchivedLeft || checks.unassignedLeft) {
    throw new Error(`пост-проверка не прошла: ${JSON.stringify(checks)}`)
  }
  return { backupDir, manifest, checks }
}

/** Откат: вернуть storage-файлы из бэкапа (DSH должен быть остановлен). */
export function rollbackRepair(backupDir, { dshHome = join(homedir(), '.dsh') } = {}) {
  const storage = join(backupDir, 'storage')
  if (!existsSync(storage)) throw new Error(`нет бэкапа storage в ${backupDir}`)
  const restored = []
  for (const name of ['workspace.json', 'session-folders.json']) {
    const src = join(storage, name)
    if (!existsSync(src)) continue
    parseJson(src)
    const dest = join(dshHome, 'storages', name)
    mkdirSync(dirname(dest), { recursive: true })
    const tmp = join(dirname(dest), `.${name}.rollback-${process.pid}.tmp`)
    cpSync(src, tmp)
    renameSync(tmp, dest)
    restored.push(dest)
  }
  return { restored, backupDir }
}

function parseArgs(argv) {
  const opts = { apply: false, startup: false, rollback: null, dshHome: process.env.DSH_HOME || join(homedir(), '.dsh'), root: REPO, targetPath: TARGET_PATH }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => { const v = argv[i + 1]; if (v === undefined) throw new Error(`нет значения для ${a}`); i += 1; return v }
    if (a === '--dry-run') opts.apply = false
    else if (a === '--apply') opts.apply = true
    else if (a === '--startup') opts.startup = true
    else if (a === '--dsh-home') opts.dshHome = resolve(next())
    else if (a === '--root') opts.root = resolve(next())
    else if (a === '--target-path') opts.targetPath = next()
    else if (a === '--rollback') opts.rollback = resolve(next())
    else if (a === '--help' || a === '-h') opts.help = true
    else throw new Error(`неизвестный аргумент: ${a}`)
  }
  return opts
}

function spawnPromptWaiter() {
  const cfg = join(REPO, 'var', 'sessions-repair-prompt.json')
  if (!existsSync(cfg)) return null
  const child = spawn(process.execPath, [join(REPO, 'scripts', 'dsh-sessions-repair-prompt.mjs'), cfg], { detached: true, stdio: 'ignore' })
  child.unref()
  return child.pid || null
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) { console.log('usage: dsh-sessions-repair.mjs [--dry-run] [--apply] [--startup] [--dsh-home <dir>] [--target-path <dir>] [--rollback <backup>]'); return }
  if (opts.rollback) { console.log(JSON.stringify(rollbackRepair(opts.rollback, { dshHome: opts.dshHome }), null, 2)); return }
  const plan = planRepair({ dshHome: opts.dshHome, targetPath: opts.targetPath })
  const summary = { attach: plan.attach.map((x) => x.id), deadArchived: plan.deadArchived.length, keptArchived: plan.keptArchived.length, unassign: plan.unassign, errors: plan.errors, counts: plan.counts }
  if (!opts.apply) { console.log(JSON.stringify({ mode: 'dry-run', ...summary }, null, 2)); return }
  const result = applyRepair(plan, { backupRoot: join(opts.root, 'inbox', 'backups') })
  const out = { mode: 'apply', at: new Date().toISOString(), ...summary, backupDir: result.backupDir, checks: result.checks }
  const resultFile = join(opts.root, 'var', 'sessions-repair-result.json')
  mkdirSync(dirname(resultFile), { recursive: true })
  writeFileSync(resultFile, `${JSON.stringify(out, null, 2)}\n`)
  console.log(JSON.stringify(out, null, 2))
  // Маркер выполнения: hook не должен сработать повторно. Entrypoint вернуть как был.
  try { rmSync(join(opts.root, 'var', 'sessions-repair-pending'), { force: true }) } catch {}
  try {
    const orig = join(opts.root, 'var', 'web-entrypoint.sh.orig')
    if (existsSync(orig)) {
      const tmp = join(dirname('/usr/local/bin/web-entrypoint.sh'), `.web-entrypoint-${process.pid}.tmp`)
      cpSync(orig, tmp)
      renameSync(tmp, '/usr/local/bin/web-entrypoint.sh')
    }
  } catch (e) { console.error('entrypoint restore:', e.message) }
  if (opts.startup) {
    const pid = spawnPromptWaiter()
    if (pid) writeFileSync(join(opts.root, 'var', 'sessions-repair-prompt.pid'), `${pid}\n`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e && e.stack || e); process.exitCode = 1 })
}
