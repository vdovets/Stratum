#!/usr/bin/env node
/**
 * @file scripts/dsh-genui-session-install.mjs
 * @role Установка/откат локального link-плагина `@stratum/genui-session` в live-профиль DSH:
 *       `package.json` (dependencies + `dsh.profile.bundles`), симлинк `node_modules/@stratum/genui-session`,
 *       `dsh plugin --profile web add link:<источник>` (если доступен pnpm). Бэкап → проверка → авто-откат.
 * @usage node scripts/dsh-genui-session-install.mjs [--plan|--status]
 *        node scripts/dsh-genui-session-install.mjs --apply <stamp>
 *        node scripts/dsh-genui-session-install.mjs --rollback <stamp>
 *        опции: --profile-dir <dir> --backup-root <dir> --profile <web>
 * @invariants 0 ИИ, 0 сети (pnpm link не требует сети); содержимое профиля не печатается;
 *             без секретов и без перезаписи чужих полей package.json.
 */
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = process.env.DSH_REPO_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..')
const PLUGIN = '@stratum/genui-session'
const DEFAULT_SRC = join(REPO, 'infra', 'dsh-genui-session')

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
    src: process.env.DSH_GENUI_SESSION_SRC || DEFAULT_SRC,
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
  opts.src = resolve(opts.src)
  return opts
}

function printUsage() {
  console.log('использование: node scripts/dsh-genui-session-install.mjs [--plan|--status|--apply <stamp>|--rollback <stamp>] [--profile-dir <dir>] [--backup-root <dir>] [--profile web]')
}

function manifestPath(opts) { return join(opts.profileDir, 'package.json') }
function linkPath(opts) { return join(opts.profileDir, 'node_modules', ...PLUGIN.split('/')) }

function readManifest(opts) { return JSON.parse(readFileSync(manifestPath(opts), 'utf8')) }

function state(opts) {
  const m = readManifest(opts)
  const dep = m.dependencies?.[PLUGIN] || ''
  const bundles = Array.isArray(m.dsh?.profile?.bundles) && m.dsh.profile.bundles.includes(PLUGIN)
  let link = null
  try {
    const st = lstatSync(linkPath(opts))
    link = st.isSymbolicLink() ? readlinkSync(linkPath(opts)) : 'not-symlink'
  } catch { /* нет симлинка */ }
  return { dep, bundles, link }
}

function sourceVersion(src) {
  try { return String(JSON.parse(readFileSync(join(src, 'package.json'), 'utf8')).version || '') } catch { return '' }
}

function dumpCheck(opts) {
  if (process.env.DSH_INSTALL_NO_DUMP === '1') return { ok: true, skipped: true }
  if (process.env.DSH_PROFILE_DIR) return { ok: true, skipped: true }
  const r = spawnSync('dsh', ['--profile', opts.profile, '--dump-config'], { encoding: 'utf8', timeout: 60000 })
  if (r.error || r.status !== 0) return { ok: false, error: r.error?.message || `код ${r.status}` }
  const text = String(r.stdout || '') + String(r.stderr || '')
  const has = text.includes(`# == ${PLUGIN}`) || text.includes("name: '@stratum/genui-session'")
  const hasId = text.includes('stratum-genui-session')
  return { ok: has && hasId, has, hasId }
}

function backup(opts) {
  const dir = join(opts.backupRoot, `${opts.stamp}-genui-session`)
  if (existsSync(dir)) throw new Error(`бэкап уже существует: ${dir}`)
  mkdirSync(dir, { recursive: true })
  for (const f of ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']) {
    const src = join(opts.profileDir, f)
    if (existsSync(src)) copyFileSync(src, join(dir, f))
  }
  const links = []
  try {
    const st = lstatSync(linkPath(opts))
    if (st.isSymbolicLink()) links.push({ name: PLUGIN, type: 'symlink', target: readlinkSync(linkPath(opts)) })
    else links.push({ name: PLUGIN, type: 'keep' })
  } catch { /* не было */ }
  writeFileSync(join(dir, 'symlinks.json'), JSON.stringify(links, null, 2) + '\n')
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ stamp: opts.stamp, at: new Date().toISOString(), profileDir: opts.profileDir, plugin: PLUGIN, src: opts.src, version: sourceVersion(opts.src) }, null, 2) + '\n')
  return dir
}

function restore(opts) {
  const dir = join(opts.backupRoot, `${opts.stamp}-genui-session`)
  if (!existsSync(join(dir, 'package.json'))) throw new Error(`нет бэкапа: ${dir}`)
  for (const f of ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']) {
    const src = join(dir, f)
    if (existsSync(src)) copyFileSync(src, join(opts.profileDir, f))
  }
  const links = existsSync(join(dir, 'symlinks.json')) ? JSON.parse(readFileSync(join(dir, 'symlinks.json'), 'utf8')) : []
  if (!links.some((l) => l.name === PLUGIN)) {
    try { unlinkSync(linkPath(opts)) } catch { /* уже нет */ }
  } else {
    const entry = links.find((l) => l.name === PLUGIN)
    try { unlinkSync(linkPath(opts)) } catch { /* уже нет */ }
    if (entry.type === 'symlink') {
      mkdirSync(dirname(linkPath(opts)), { recursive: true })
      symlinkSync(entry.target, linkPath(opts))
    }
  }
  return dir
}

function apply(opts) {
  const version = sourceVersion(opts.src)
  if (!version) {
    console.error(`отказ: нет ${join(opts.src, 'package.json')} с version`)
    process.exit(1)
  }
  const before = state(opts)
  if (before.dep && before.bundles && before.link && before.link !== 'not-symlink') {
    console.log(`уже установлено: ${PLUGIN} ${before.dep}`)
    return
  }
  const dir = backup(opts)
  let failed = ''
  try {
    if (process.env.DSH_INSTALL_NO_PNPM !== '1') {
      const r = spawnSync('dsh', ['plugin', '--profile', opts.profile, 'add', `link:${opts.src}`], { encoding: 'utf8', timeout: 180000 })
      if (r.error || r.status !== 0) {
        const tail = `${String(r.stdout || '')}${String(r.stderr || '')}`.trim().split('\n').slice(-4).join(' | ')
        throw new Error(`dsh plugin add: ${r.error?.message || `код ${r.status}`}${tail ? `: ${tail}` : ''}`)
      }
    }
    const m = readManifest(opts)
    m.dependencies = m.dependencies || {}
    m.dependencies[PLUGIN] = `link:${opts.src}`
    m.dsh = m.dsh || {}
    m.dsh.profile = m.dsh.profile || {}
    const bundles = Array.isArray(m.dsh.profile.bundles) ? m.dsh.profile.bundles : []
    if (!bundles.includes(PLUGIN)) bundles.push(PLUGIN)
    m.dsh.profile.bundles = bundles
    writeFileSync(manifestPath(opts), JSON.stringify(m, null, 2) + '\n')
    const lp = linkPath(opts)
    let current = null
    try { current = lstatSync(lp) } catch { /* нет */ }
    if (current) {
      if (current.isSymbolicLink()) unlinkSync(lp)
      else throw new Error(`ожидался симлинк, а найден каталог/файл: ${lp}`)
    }
    mkdirSync(dirname(lp), { recursive: true })
    symlinkSync(opts.src, lp)
    const after = state(opts)
    if (!after.dep || !after.bundles || !after.link || after.link === 'not-symlink') throw new Error(`после установки неполное состояние: ${JSON.stringify(after)}`)
    const dump = dumpCheck(opts)
    if (!dump.ok) throw new Error(`проверка dump-config не прошла: ${JSON.stringify(dump)}`)
    console.log(`установлено: ${PLUGIN} ${version} (${opts.src}); бэкап: ${dir}`)
  } catch (e) {
    failed = e?.message || String(e)
    try {
      restore(opts)
      console.error(`ошибка: ${failed} — выполнен автоматический откат из ${dir}`)
    } catch (re) {
      console.error(`ошибка: ${failed}; АВТООТКАТ НЕ УДАЛСЯ: ${re?.message || re} (бэкап ${dir})`)
    }
    process.exit(1)
  }
}

function status(opts) {
  const st = state(opts)
  const ver = sourceVersion(opts.src)
  console.log(`плагин: ${PLUGIN} (источник ${opts.src}, версия ${ver || '?'})`)
  console.log(`профиль: ${opts.profileDir}`)
  console.log(`dependency: ${st.dep || 'нет'}`)
  console.log(`dsh.profile.bundles: ${st.bundles ? 'да' : 'нет'}`)
  console.log(`симлинк node_modules: ${st.link || 'нет'}`)
}

const opts = parseArgs(process.argv.slice(2))
if (!existsSync(manifestPath(opts))) {
  console.error(`нет профиля: ${manifestPath(opts)}`)
  process.exit(2)
}
try {
  if (opts.mode === 'plan') {
    console.log('план: установить link-плагин @stratum/genui-session (dependency + dsh.profile.bundles + симлинк)')
    console.log(`бэкап будет в: ${join(opts.backupRoot, `${opts.stamp || '<stamp>'}-genui-session`)}`)
    status(opts)
    const dump = dumpCheck(opts)
    console.log(`dump-config видит плагин: ${dump.skipped ? 'пропущено' : dump.ok ? 'да' : 'нет'}`)
  } else if (opts.mode === 'status') {
    status(opts)
  } else if (opts.mode === 'apply') {
    apply(opts)
  } else if (opts.mode === 'rollback') {
    const dir = restore(opts)
    const st = state(opts)
    console.log(`откат выполнен из ${dir}; dependency=${st.dep || 'нет'} bundles=${st.bundles ? 'да' : 'нет'} link=${st.link || 'нет'}`)
  }
} catch (e) {
  console.error(`ошибка: ${e?.message || e}`)
  process.exit(1)
}
