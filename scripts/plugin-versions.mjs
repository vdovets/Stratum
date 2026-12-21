#!/usr/bin/env node
/**
 * @file scripts/plugin-versions.mjs
 * @role Статическая проверка версий плагинов `infra/`: package.json == VERSION
 *       в index.js (если есть) == верх CHANGELOG.md (если есть); критичные
 *       плагины обязаны иметь оба маркера. `--live` сверяет ещё и
 *       `~/.dsh/plugins-live/<плагин>/package.json` с `infra/<плагин>`.
 * @usage node scripts/plugin-versions.mjs [--check] [--json] [--root <dir>]
 *        [--live] [--plugins-live <dir>]
 * @exports checkPluginVersions, checkLiveDrift
 * @invariants Только читает файлы; 0 ИИ, 0 сети; код возврата 0/1/2.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
export const CRITICAL = ['dsh-control', 'dsh-no-ai-window', 'dsh-deferred-tools', 'dsh-vision-guard', 'dsh-token-tweaks', 'spiral-home']

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

/** Версии infra-плагинов @stratum/*: package.json == VERSION == верх CHANGELOG.md. */
export function checkPluginVersions(root = ROOT) {
  const infra = join(root, 'infra')
  const errors = []
  const warnings = []
  const plugins = []
  if (!existsSync(infra)) return { ok: false, errors: ['нет infra/'], warnings, plugins }
  const dirs = readdirSync(infra, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  for (const dir of dirs) {
    const pkgFile = join(infra, dir, 'package.json')
    if (!existsSync(pkgFile)) continue
    const pkg = readJson(pkgFile)
    if (!pkg) { errors.push(`${dir}: битый package.json`); continue }
    if (!String(pkg.name || '').startsWith('@stratum/')) continue
    const version = String(pkg.version || '')
    const critical = CRITICAL.includes(dir)
    let indexVersion = null
    const idx = join(infra, dir, 'index.js')
    if (existsSync(idx)) {
      const m = /VERSION\s*=\s*['"]([^'"]+)['"]/.exec(readFileSync(idx, 'utf8'))
      if (m) indexVersion = m[1]
    }
    let changelogTop = null
    const cl = join(infra, dir, 'CHANGELOG.md')
    if (existsSync(cl)) {
      const m = /^##\s+(\d+\.\d+\.\d+)/m.exec(readFileSync(cl, 'utf8'))
      if (m) changelogTop = m[1]
    }
    if (!version) errors.push(`${dir}: нет version в package.json`)
    if (indexVersion && indexVersion !== version) errors.push(`${dir}: VERSION в index.js ${indexVersion} != package.json ${version}`)
    if (changelogTop && changelogTop !== version) errors.push(`${dir}: верх CHANGELOG.md ${changelogTop} != package.json ${version}`)
    if (critical && !indexVersion) errors.push(`${dir}: критичный плагин без VERSION в index.js`)
    if (critical && !changelogTop) errors.push(`${dir}: критичный плагин без заголовка версии в CHANGELOG.md`)
    if (!critical && !changelogTop) warnings.push(`${dir}: нет CHANGELOG.md — версия не подтверждена`)
    plugins.push({ dir, name: pkg.name, version, indexVersion, changelogTop })
  }
  return { ok: errors.length === 0, errors, warnings, plugins }
}

/** --live: staged-копии plugins-live не должны отставать от infra по версии. */
export function checkLiveDrift({ root = ROOT, liveDir = join(homedir(), '.dsh', 'plugins-live') } = {}) {
  const base = checkPluginVersions(root)
  const errors = [...base.errors]
  const drifts = []
  if (existsSync(liveDir)) {
    for (const dir of readdirSync(liveDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
      const livePkg = readJson(join(liveDir, dir, 'package.json'))
      const infraPkg = readJson(join(root, 'infra', dir, 'package.json'))
      if (!livePkg || !infraPkg) continue
      if (livePkg.version !== infraPkg.version) drifts.push(`${dir}: live ${livePkg.version} != infra ${infraPkg.version}`)
    }
  }
  return { ok: errors.length === 0 && drifts.length === 0, errors, drifts, warnings: base.warnings }
}

function main(argv = process.argv.slice(2)) {
  const value = (flag, fallback = '') => {
    const i = argv.indexOf(flag)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/plugin-versions.mjs [--check] [--json] [--root <dir>] [--live] [--plugins-live <dir>]')
    return 0
  }
  const root = value('--root', ROOT)
  const live = argv.includes('--live')
  const res = live
    ? checkLiveDrift({ root, ...(value('--plugins-live') ? { liveDir: value('--plugins-live') } : {}) })
    : checkPluginVersions(root)
  if (argv.includes('--json')) console.log(JSON.stringify(res, null, 2))
  else if (res.ok) console.log(`версии плагинов: ок (${res.plugins?.length ?? '—'}${live ? `, дрейф live: ${res.drifts.length}` : ''})`)
  else {
    for (const e of res.errors || []) console.log(`ошибка: ${e}`)
    for (const d of res.drifts || []) console.log(`дрейф: ${d}`)
    for (const w of res.warnings || []) console.log(`предупреждение: ${w}`)
  }
  return res.ok ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main())
