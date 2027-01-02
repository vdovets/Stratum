#!/usr/bin/env node
/**
 * @file scripts/liveshare-enable.mjs
 * @role Включение/откат слоя LiveShare (owner) в профиле DSH `web`:
 *       бандл `@deepseek-ai/dsh-experimental-liveshare` в `dsh.profile.bundles`
 *       + конфиг владельца поверх вставленной бандлом строки `liveshare-share-host`.
 *       Бэкап → проверка → откат; содержимое профиля не печатается.
 * @usage node scripts/liveshare-enable.mjs --plan|--status
 *        node scripts/liveshare-enable.mjs --apply <stamp>
 *        node scripts/liveshare-enable.mjs --rollback <stamp>
 *        опции: --home <DSH_HOME> --profile <web>
 * @invariants 0 ИИ, 0 сети; значение секретов не читается и не печатается;
 *             без перезаписи чужих полей package.json; повторный --apply идемпотентен.
 * @notes После --apply нужен рестарт DSH (scripts/dsh-restart-dsh.sh / dsh-restart-guard.mjs).
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const BUNDLE = '@deepseek-ai/dsh-experimental-liveshare'
const ROW_ID = 'liveshare-share-host'
const MARK = '# LiveShare (owner): шеринг сессий через self-hosted relay dsh-liveshare-relay (docs/decisions/2027-01-02-liveshare-relay.md).'
const BLOCK = [
  '',
  MARK,
  `- id: ${ROW_ID}`,
  '  config:',
  '    ownerIdentityProvider: relay',
  '    ownerIdentityTenant: default',
  '    ownerIdentitySubject: owner',
  '    ownerIdentityDisplayName: Владелец',
  '    allowedSubjectIds: []',
  '    ownerStateFile: /root/.dsh/liveshare/owner-shares.json',
  '',
].join('\n')

function parseArgs(argv) {
  const opts = { mode: 'plan', stamp: '', home: process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), profile: process.env.DSH_PROFILE || 'web' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--plan' || a === '--check') opts.mode = 'plan'
    else if (a === '--status') opts.mode = 'status'
    else if (a === '--apply') { opts.mode = 'apply'; opts.stamp = argv[++i] || '' }
    else if (a === '--rollback') { opts.mode = 'rollback'; opts.stamp = argv[++i] || '' }
    else if (a === '--home') opts.home = argv[++i] || ''
    else if (a === '--profile') opts.profile = argv[++i] || ''
    else if (a === '--help' || a === '-h') { console.log('использование: node scripts/liveshare-enable.mjs --plan|--status|--apply <stamp>|--rollback <stamp> [--home <dir>] [--profile web]'); process.exit(0) }
    else { console.error(`неизвестный аргумент: ${a}`); process.exit(2) }
  }
  if ((opts.mode === 'apply' || opts.mode === 'rollback') && !opts.stamp) {
    console.error(`нужен штамп: --${opts.mode} <stamp>`); process.exit(2)
  }
  return opts
}

function paths(opts) {
  const dir = path.join(opts.home, 'profiles', opts.profile)
  return {
    dir,
    pkg: path.join(dir, 'package.json'),
    patch: path.join(dir, 'cordis.patch.yml'),
    backupRoot: path.join(opts.home, 'profile-backups'),
  }
}

function readState(p) {
  const pkg = JSON.parse(fs.readFileSync(p.pkg, 'utf8'))
  const bundles = pkg.dsh?.profile?.bundles
  const bundle = Array.isArray(bundles) && bundles.includes(BUNDLE)
  const patch = fs.existsSync(p.patch) ? fs.readFileSync(p.patch, 'utf8') : ''
  const row = patch.includes(`- id: ${ROW_ID}`)
  const mark = patch.includes(MARK)
  return { bundle, row, mark }
}

function plan() {
  const p = paths(opts)
  const s = readState(p)
  console.log(`liveshare: bundle=${s.bundle ? 'да' : 'нет'} row=${s.row ? 'да' : 'нет'} mark=${s.mark ? 'да' : 'нет'} (профиль ${opts.profile})`)
  if (s.bundle && s.row && s.mark) console.log('liveshare: ок — слой включён (нужен рестарт, если ещё не перезапускали)')
  else if (!s.bundle) console.log('liveshare: нужно --apply <stamp>: добавить бандл в dsh.profile.bundles + конфиг-строку')
  else console.log('liveshare: частично — повторный --apply <stamp> доведёт')
  return 0
}

function apply(stamp) {
  const p = paths(opts)
  const before = readState(p)
  if (before.bundle && before.row && before.mark) { console.log('liveshare: уже включено, ничего не меняю'); return 0 }
  const backup = path.join(p.backupRoot, stamp)
  if (fs.existsSync(backup)) { console.error(`liveshare: бэкап ${stamp} уже есть — выберите другой штамп`); return 2 }
  fs.mkdirSync(backup, { recursive: true, mode: 0o700 })
  fs.copyFileSync(p.pkg, path.join(backup, 'package.json'))
  if (fs.existsSync(p.patch)) fs.copyFileSync(p.patch, path.join(backup, 'cordis.patch.yml'))
  fs.writeFileSync(path.join(backup, 'rollback.sh'), [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `cp -p "${path.join(backup, 'package.json')}" "${p.pkg}"`,
    `[ -f "${path.join(backup, 'cordis.patch.yml')}" ] && cp -p "${path.join(backup, 'cordis.patch.yml')}" "${p.patch}"`,
    'echo "liveshare rollback ok — нужен рестарт DSH (docker restart dsh / dsh-restart-guard.mjs)"',
    '',
  ].join('\n'), { mode: 0o700 })

  try {
    const pkgRaw = fs.readFileSync(p.pkg, 'utf8')
    const pkg = JSON.parse(pkgRaw)
    const mode = fs.statSync(p.pkg).mode & 0o777
    pkg.dsh = pkg.dsh || {}
    pkg.dsh.profile = pkg.dsh.profile || {}
    pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
    if (!pkg.dsh.profile.bundles.includes(BUNDLE)) pkg.dsh.profile.bundles.push(BUNDLE)
    fs.writeFileSync(p.pkg, JSON.stringify(pkg, null, 2) + '\n', { mode })
    const patchRaw = fs.existsSync(p.patch) ? fs.readFileSync(p.patch, 'utf8') : ''
    const patchMode = fs.existsSync(p.patch) ? (fs.statSync(p.patch).mode & 0o777) : 0o600
    const sep = patchRaw.endsWith('\n') ? '' : '\n'
    const add = patchRaw.includes(MARK) ? '' : (patchRaw.includes(`- id: ${ROW_ID}`) ? [
      '', MARK, `- id: ${ROW_ID}`, '  config:', '    ownerIdentityProvider: relay', '    ownerIdentityTenant: default',
      '    ownerIdentitySubject: owner', '    ownerIdentityDisplayName: Владелец', '    allowedSubjectIds: []',
      '    ownerStateFile: /root/.dsh/liveshare/owner-shares.json', '',
    ].join('\n') : BLOCK)
    fs.writeFileSync(p.patch, patchRaw + sep + add, { mode: patchMode })
    const after = readState(p)
    if (!(after.bundle && after.row && after.mark)) throw new Error(`проверка после правки не прошла: ${JSON.stringify(after)}`)
    console.log(`liveshare: включено, бэкап ${stamp} (${path.join(p.backupRoot, stamp)})`)
    console.log('liveshare: дальше — рестарт DSH (рекомендуется scripts/dsh-restart-dsh.sh через ssh / guard)')
    return 0
  } catch (error) {
    fs.copyFileSync(path.join(backup, 'package.json'), p.pkg)
    if (fs.existsSync(path.join(backup, 'cordis.patch.yml'))) fs.copyFileSync(path.join(backup, 'cordis.patch.yml'), p.patch)
    console.error(`liveshare: ошибка, профиль возвращён из бэкапа: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

function rollback(stamp) {
  const p = paths(opts)
  const backup = path.join(p.backupRoot, stamp)
  const bPkg = path.join(backup, 'package.json')
  const bPatch = path.join(backup, 'cordis.patch.yml')
  if (!fs.existsSync(bPkg)) { console.error(`liveshare: нет бэкапа ${stamp}`); return 2 }
  fs.copyFileSync(bPkg, p.pkg)
  if (fs.existsSync(bPatch)) fs.copyFileSync(bPatch, p.patch)
  const after = readState(p)
  if (after.bundle || after.mark) { console.error(`liveshare: после отката слой ещё виден: ${JSON.stringify(after)}`); return 1 }
  console.log(`liveshare: откат ${stamp} ок — нужен рестарт DSH`)
  return 0
}

const opts = parseArgs(process.argv.slice(2))
process.exit(opts.mode === 'apply' ? apply(opts.stamp) : opts.mode === 'rollback' ? rollback(opts.stamp) : plan())
