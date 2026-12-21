#!/usr/bin/env node
/**
 * @file scripts/dsh-remove-spiral-wrappers.mjs
 * @role Удаление/возврат четырёх бывших обёрток (`@stratum/one-gate`, `@stratum/agent-diet`,
 *       `@stratum/spiral-guards`, `@stratum/no-ai-window`) из live-профиля DSH:
 *       `package.json` (dependencies + `dsh.profile.bundles`) и симлинки `node_modules/@stratum/*`.
 *       Только после отдельного «да» владельца; бэкап → проверка → авто-откат при провале.
 * @usage node scripts/dsh-remove-spiral-wrappers.mjs [--plan|--status]
 *        node scripts/dsh-remove-spiral-wrappers.mjs --apply <stamp>
 *        node scripts/dsh-remove-spiral-wrappers.mjs --rollback <stamp>
 *        опции: --profile-dir <dir> --backup-root <dir> --profile <name>
 * @invariants 0 ИИ, 0 сети; содержимое профиля не печатается (только имена);
 *             без перенесённого хука в spiral-home удаление запрещено.
 */
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = process.env.DSH_REPO_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..')
const WRAPPERS = [
  { name: '@stratum/one-gate', dir: 'dsh-one-gate' },
  { name: '@stratum/agent-diet', dir: 'dsh-agent-diet' },
  { name: '@stratum/spiral-guards', dir: 'dsh-spiral-guards' },
  { name: '@stratum/no-ai-window', dir: 'dsh-no-ai-window' },
]
const NAMES = WRAPPERS.map((w) => w.name)
const DEP_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies']

function defaultProfileDir() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profile = process.env.DSH_PROFILE || 'web'
  return join(home, 'profiles', profile)
}

function parseArgs(argv) {
  const opts = {
    mode: 'plan',
    stamp: '',
    profileDir: process.env.DSH_PROFILE_DIR || defaultProfileDir(),
    backupRoot: process.env.BACKUP_ROOT || join(REPO, 'inbox', 'backups'),
    profile: process.env.DSH_PROFILE || 'web',
  }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--plan' || a === '--check') opts.mode = 'plan'
    else if (a === '--status') opts.mode = 'status'
    else if (a === '--apply') { opts.mode = 'apply'; opts.stamp = argv[++i] || '' }
    else if (a === '--rollback') { opts.mode = 'rollback'; opts.stamp = argv[++i] || '' }
    else if (a === '--profile-dir') opts.profileDir = argv[++i] || ''
    else if (a === '--backup-root') opts.backupRoot = argv[++i] || ''
    else if (a === '--profile') opts.profile = argv[++i] || ''
    else if (a === '--help' || a === '-h') { printUsage(); process.exit(0) }
    else { console.error(`неизвестный аргумент: ${a}`); printUsage(); process.exit(2) }
  }
  if ((opts.mode === 'apply' || opts.mode === 'rollback') && !opts.stamp) {
    console.error(`нужен штамп: --${opts.mode} <stamp>`)
    printUsage()
    process.exit(2)
  }
  return opts
}

function printUsage() {
  console.log('использование: node scripts/dsh-remove-spiral-wrappers.mjs [--plan|--status|--apply <stamp>|--rollback <stamp>] [--profile-dir <dir>] [--backup-root <dir>] [--profile <web>]')
}

function manifestPath(opts) { return join(opts.profileDir, 'package.json') }
function symlinkPath(opts, name) { return join(opts.profileDir, 'node_modules', ...name.split('/')) }

function readManifest(opts) {
  return JSON.parse(readFileSync(manifestPath(opts), 'utf8'))
}

function wrapperState(manifest, opts) {
  const deps = []
  for (const field of DEP_FIELDS) {
    for (const name of Object.keys(manifest[field] || {})) {
      if (NAMES.includes(name) && !deps.includes(name)) deps.push(name)
    }
  }
  const bundles = (manifest.dsh?.profile?.bundles || []).filter((name) => NAMES.includes(name))
  const links = []
  for (const w of WRAPPERS) {
    try {
      lstatSync(symlinkPath(opts, w.name))
      links.push(w.name)
    } catch { /* нет симлинка */ }
  }
  return { deps: deps.sort(), bundles, links }
}

function hookMigrated() {
  try {
    const src = readFileSync(join(REPO, 'infra', 'spiral-home', 'index.js'), 'utf8')
    return src.includes("'agent/pre-step'") || src.includes('"agent/pre-step"')
  } catch { return false }
}

function dumpConfigCheck(opts) {
  if (process.env.DSH_REMOVE_NO_DUMP === '1') return { ok: true, skipped: true }
  if (process.env.DSH_PROFILE_DIR) return { ok: true, skipped: true }
  const r = spawnSync('dsh', ['--profile', opts.profile, '--dump-config'], { encoding: 'utf8', timeout: 60000 })
  if (r.error || r.status !== 0) {
    return { ok: false, error: `dump-config: ${r.error?.message || `код ${r.status}`}`, output: String(r.stdout || '') + String(r.stderr || '') }
  }
  const text = String(r.stdout || '') + String(r.stderr || '')
  const stillPresent = NAMES.filter((name) => text.includes(`# == ${name}`) || text.includes(`id: stratum-${name.split('/')[1]}`))
  const hasSpiral = text.includes('# == @stratum/spiral-home') || text.includes("name: '@stratum/spiral-home'")
  return { ok: stillPresent.length === 0 && hasSpiral, stillPresent, hasSpiral }
}

function backup(opts) {
  const backupDir = join(opts.backupRoot, `${opts.stamp}-wrappers`)
  if (existsSync(backupDir)) throw new Error(`бэкап уже существует: ${backupDir}`)
  mkdirSync(backupDir, { recursive: true })
  const files = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']
  for (const f of files) {
    const src = join(opts.profileDir, f)
    if (existsSync(src)) copyFileSync(src, join(backupDir, f))
  }
  const symlinks = []
  for (const w of WRAPPERS) {
    const p = symlinkPath(opts, w.name)
    let st
    try { st = lstatSync(p) } catch { continue }
    if (st.isSymbolicLink()) {
      symlinks.push({ name: w.name, type: 'symlink', target: readlinkSync(p) })
    } else {
      const rel = join('node_modules', w.name)
      mkdirSync(dirname(join(backupDir, rel)), { recursive: true })
      cpSync(p, join(backupDir, rel), { recursive: true })
      symlinks.push({ name: w.name, type: 'copy' })
    }
  }
  writeFileSync(join(backupDir, 'symlinks.json'), JSON.stringify(symlinks, null, 2) + '\n')
  writeFileSync(join(backupDir, 'meta.json'), JSON.stringify({ stamp: opts.stamp, at: new Date().toISOString(), profileDir: opts.profileDir, wrappers: NAMES }, null, 2) + '\n')
  return { backupDir, symlinks }
}

function restore(opts) {
  const backupDir = join(opts.backupRoot, `${opts.stamp}-wrappers`)
  if (!existsSync(join(backupDir, 'package.json'))) throw new Error(`нет бэкапа: ${backupDir}`)
  for (const f of ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']) {
    const src = join(backupDir, f)
    if (existsSync(src)) copyFileSync(src, join(opts.profileDir, f))
  }
  const symlinks = existsSync(join(backupDir, 'symlinks.json')) ? JSON.parse(readFileSync(join(backupDir, 'symlinks.json'), 'utf8')) : []
  for (const s of symlinks) {
    const p = symlinkPath(opts, s.name)
    try { unlinkSync(p) } catch { /* уже нет */ }
    if (s.type === 'symlink') {
      mkdirSync(dirname(p), { recursive: true })
      symlinkSync(s.target, p)
    } else {
      const rel = join('node_modules', s.name)
      if (existsSync(join(backupDir, rel))) {
        mkdirSync(dirname(p), { recursive: true })
        cpSync(join(backupDir, rel), p, { recursive: true })
      }
    }
  }
  return backupDir
}

function stripWrappers(manifest) {
  let removedDeps = 0
  for (const field of DEP_FIELDS) {
    if (!manifest[field]) continue
    for (const name of NAMES) {
      if (name in manifest[field]) {
        delete manifest[field][name]
        removedDeps += 1
      }
    }
  }
  const before = Array.isArray(manifest.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles.length : 0
  if (Array.isArray(manifest.dsh?.profile?.bundles)) {
    manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter((name) => !NAMES.includes(name))
  }
  const after = Array.isArray(manifest.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles.length : 0
  return { removedDeps, removedBundles: before - after }
}

function apply(opts) {
  if (!hookMigrated()) {
    console.error('отказ: в infra/spiral-home/index.js нет хука agent/pre-step — сначала перенос хука в Spiral UI')
    process.exit(1)
  }
  const before = wrapperState(readManifest(opts), opts)
  if (!before.deps.length && !before.bundles.length && !before.links.length) {
    console.log('обёрток в профиле нет — нечего удалять')
    return
  }
  const { backupDir } = backup(opts)
  let failed = ''
  try {
    if (process.env.DSH_REMOVE_NO_PNPM !== '1') {
      const r = spawnSync('dsh', ['plugin', '--profile', opts.profile, 'remove', ...NAMES], { encoding: 'utf8', timeout: 180000 })
      if (r.error || r.status !== 0) {
        const tail = `${String(r.stdout || '')}${String(r.stderr || '')}`.trim().split('\n').slice(-4).join(' | ')
        throw new Error(`pnpm remove: ${r.error?.message || `код ${r.status}`}${tail ? `: ${tail}` : ''}`)
      }
    }
    const manifest = readManifest(opts)
    stripWrappers(manifest)
    writeFileSync(manifestPath(opts), JSON.stringify(manifest, null, 2) + '\n')
    for (const w of WRAPPERS) {
      const p = symlinkPath(opts, w.name)
      let st
      try { st = lstatSync(p) } catch { continue }
      if (st.isSymbolicLink()) unlinkSync(p)
      else throw new Error(`ожидался симлинк, а найден каталог/файл: ${w.name}`)
    }
    const afterState = wrapperState(readManifest(opts), opts)
    if (afterState.deps.length || afterState.bundles.length || afterState.links.length) {
      throw new Error(`после удаления остались следы: ${JSON.stringify(afterState)}`)
    }
    const dump = dumpConfigCheck(opts)
    if (!dump.ok) throw new Error(`проверка dump-config не прошла: ${JSON.stringify(dump)}`)
    if (!dump.skipped && !hookMigrated()) throw new Error('spiral-home без хука agent/pre-step')
    console.log(`удалено из профиля: ${NAMES.join(', ')}`)
    console.log(`бэкап: ${backupDir}`)
  } catch (e) {
    failed = e?.message || String(e)
    try {
      restore(opts)
      console.error(`ошибка: ${failed} — выполнен автоматический откат из ${backupDir}`)
    } catch (re) {
      console.error(`ошибка: ${failed}; АВТООТКАТ НЕ УДАЛСЯ: ${re?.message || re} (бэкап ${backupDir})`)
    }
    process.exit(1)
  }
}

function status(opts) {
  const manifest = readManifest(opts)
  const st = wrapperState(manifest, opts)
  console.log(`профиль: ${opts.profileDir}`)
  console.log(`обёртки: deps=${st.deps.length} bundles=${st.bundles.length} links=${st.links.length}`)
  for (const w of WRAPPERS) {
    const parts = []
    if (st.deps.includes(w.name)) parts.push('deps')
    if (st.bundles.includes(w.name)) parts.push('bundles')
    if (st.links.includes(w.name)) parts.push('link')
    console.log(`- ${w.name}: ${parts.length ? parts.join(', ') : 'нет'}`)
  }
  console.log(`хук в spiral-home: ${hookMigrated() ? 'да' : 'нет'}`)
}

const opts = parseArgs(process.argv.slice(2))
if (!existsSync(manifestPath(opts))) {
  console.error(`нет профиля: ${manifestPath(opts)}`)
  process.exit(2)
}
try {
  if (opts.mode === 'plan') {
    console.log('план: снять 4 обёртки из профиля (package.json dependencies + dsh.profile.bundles + симлинки)')
    console.log(`бэкап будет в: ${join(opts.backupRoot, `${opts.stamp || '<stamp>'}-wrappers`)}`)
    status(opts)
    const dump = dumpConfigCheck(opts)
    console.log(`dump-config без обёрток (сейчас): ${dump.skipped ? 'пропущено' : dump.ok ? 'да' : 'нет'}`)
  } else if (opts.mode === 'status') {
    status(opts)
  } else if (opts.mode === 'apply') {
    apply(opts)
  } else if (opts.mode === 'rollback') {
    const dir = restore(opts)
    const st = wrapperState(readManifest(opts), opts)
    console.log(`откат выполнен из ${dir}; deps=${st.deps.length} bundles=${st.bundles.length} links=${st.links.length}`)
  }
} catch (e) {
  console.error(`ошибка: ${e?.message || e}`)
  process.exit(1)
}
