#!/usr/bin/env node
/**
 * @file scripts/dsh-profile-hygiene.mjs
 * @role Безопасная гигиена профиля DSH без чтения секретов целиком: ищет
 *       дубли top-level блоков (llm-pi-ai), мёртвые allowedModels и
 *       modelOverrides вне каталога моделей профиля. Только предпросмотр;
 *       правка — маленьким диффом с --confirm, бэкапом и проверкой/откатом.
 * @usage node scripts/dsh-profile-hygiene.mjs [--check] [--json]
 *        node scripts/dsh-profile-hygiene.mjs --apply --stamp <stamp> --confirm
 *        node scripts/dsh-profile-hygiene.mjs --rollback <stamp> --confirm
 *        опции: --profile <cordis.patch.yml> --backup-root <каталог>
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultProfile, sections } from './dsh-profile-presets.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const BACKUP_ROOT = join(ROOT, '.cache', 'backups')

function topId(lines, sec) {
  for (let i = sec.start; i <= sec.end; i += 1) {
    const m = /^-\s+id:\s*(\S+)\s*$/.exec(lines[i])
    if (m) return m[1]
  }
  return ''
}

export function inspectProfileText(text) {
  const lines = text.split('\n')
  const secs = sections(lines)
  const ids = secs.map((sec) => topId(lines, sec)).filter(Boolean)
  const counts = new Map()
  for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1)
  const duplicates = [...counts].filter(([, count]) => count > 1).map(([id, count]) => ({ id, count }))
  const catalogModels = new Set()
  const providers = new Set()
  let llmBlocks = 0
  let catalogAvailable = false
  const deadOverrides = []
  const removal = new Set()
  for (const sec of secs) {
    const id = topId(lines, sec)
    if (id === 'llm-pi-ai') llmBlocks += 1
    if (id !== 'llm-pi-ai' && !id.startsWith('llm-')) continue
    let inProviders = false
    for (let i = sec.start; i <= sec.end; i += 1) {
      const line = lines[i]
      if (/^\s+providers:\s*$/.test(line)) { inProviders = true; catalogAvailable = true; continue }
      if (inProviders) {
        const p = /^\s{4,8}([A-Za-z0-9_-]+):\s*$/.exec(line)
        if (p && !/^\s{8,}/.test(line)) providers.add(p[1])
        const m = /^\s{10,}-\s+id:\s+(\S+)\s*$/.exec(line)
        if (m) catalogModels.add(m[1])
        if (/^\s{2}\S/.test(line) && !/^\s+providers:/.test(line)) inProviders = false
      }
    }
  }
  for (const sec of secs) {
    const id = topId(lines, sec)
    if (id !== 'llm-pi-ai' && !id.startsWith('llm-')) continue
    let overrideBase = -1
    let entries = []
    const flush = () => {
      for (const entry of entries) {
        if (!catalogModels.has(entry.key)) {
          deadOverrides.push({ model: entry.key, index: entry.start })
          for (let k = entry.start; k <= entry.end; k += 1) removal.add(k)
        }
      }
      entries = []
    }
    for (let i = sec.start; i <= sec.end; i += 1) {
      const line = lines[i]
      if (/^\s+modelOverrides:\s*\{\}\s*$/.test(line)) continue
      if (/^\s+modelOverrides:\s*$/.test(line)) { overrideBase = line.search(/\S/); entries = []; continue }
      if (overrideBase < 0) continue
      if (line.trim() === '') continue
      const indent = line.search(/\S/)
      if (indent <= overrideBase) { flush(); overrideBase = -1; continue }
      const m = /^\s+['"]?([^'":#]+)['"]?:\s*/.exec(line)
      if (!m) continue
      if (entries.length === 0) entries.push({ indent, key: m[1].trim(), start: i, end: i })
      else {
        const entry = entries[entries.length - 1]
        if (indent === entry.indent) entries.push({ indent, key: m[1].trim(), start: i, end: i })
        else if (indent > entry.indent) entry.end = i
      }
    }
    flush()
  }
  const allowedModels = []
  const deadAllowed = []
  for (const sec of secs) {
    const body = lines.slice(sec.start, sec.end + 1).join('\n')
    if (!/^\s+allowedModels:\s*$/m.test(body)) continue
    for (let i = sec.start; i <= sec.end; i += 1) {
      const p = /^(\s*)-\s+provider:\s*(\S+)\s*$/.exec(lines[i])
      if (!p) continue
      const nm = /^\s+model:\s*(\S+)\s*$/.exec(lines[i + 1] || '')
      if (!nm) continue
      const provider = p[2]
      const model = nm[1]
      const allowed = { provider, model, providerLine: i, modelLine: i + 1 }
      allowedModels.push(allowed)
      if (catalogAvailable && (!catalogModels.has(model) || (providers.size > 0 && !providers.has(provider)))) {
        deadAllowed.push(allowed)
        removal.add(i)
        removal.add(i + 1)
      }
    }
  }
  const clean = duplicates.length === 0 && deadAllowed.length === 0 && deadOverrides.length === 0
  return {
    duplicates,
    deadAllowed,
    deadOverrides,
    removalLines: [...removal].sort((a, b) => a - b),
    counts: { llmBlocks, catalogModels: catalogModels.size, providers: providers.size, allowedModels: allowedModels.length },
    catalogAvailable,
    clean,
    safeToApply: duplicates.length === 0 && (deadAllowed.length > 0 || deadOverrides.length > 0),
  }
}

export function formatHygieneReport(info) {
  const lines = [
    `llm-pi-ai блоков: ${info.counts.llmBlocks}; дубли top-level: ${info.duplicates.length ? info.duplicates.map((d) => `${d.id}×${d.count}`).join(', ') : 'нет'}`,
    `каталог моделей профиля: ${info.counts.catalogModels} (провайдеров ${info.counts.providers}); allowedModels: ${info.counts.allowedModels}; мёртвых: ${info.deadAllowed.length}`,
    `modelOverrides вне каталога: ${info.deadOverrides.length}`,
    info.catalogAvailable ? '' : 'каталог моделей не найден — проверка мёртвых записей пропущена',
    info.clean ? 'итог: чисто, правка не нужна' : `итог: требуют внимания — дубли: ${info.duplicates.length}, мёртвые allowedModels: ${info.deadAllowed.length}, modelOverrides: ${info.deadOverrides.length}`,
  ].filter(Boolean)
  for (const d of info.deadAllowed) lines.push(`  мёртвая запись allowedModels: ${d.provider}/${d.model} (строки ${d.providerLine + 1}, ${d.modelLine + 1})`)
  for (const d of info.deadOverrides) lines.push(`  мёртвый modelOverride: ${d.model} (строка ${d.index + 1})`)
  return lines.join('\n')
}

export function applyHygiene({ profilePath = defaultProfile(), stamp, backupRoot = BACKUP_ROOT, confirm = false } = {}) {
  if (!confirm) return { ok: false, changed: false, error: 'нужно --confirm для правки профиля' }
  if (!stamp || !/^[A-Za-z0-9._-]+$/.test(stamp)) return { ok: false, changed: false, error: 'нужен штамп --stamp (буквы/цифры/._-) ' }
  if (!existsSync(profilePath)) return { ok: false, changed: false, error: 'нет профиля: ' + profilePath }
  const before = inspectProfileText(readFileSync(profilePath, 'utf8'))
  if (before.clean) return { ok: true, changed: false, removed: 0, info: before }
  if (!before.safeToApply) return { ok: false, changed: false, error: 'дубли top-level блоков требуют ручного small-диффа', info: before }
  const backupDir = join(backupRoot, stamp)
  const backupPath = join(backupDir, 'cordis.patch.yml')
  mkdirSync(backupDir, { recursive: true })
  copyFileSync(profilePath, backupPath)
  const lines = readFileSync(profilePath, 'utf8').split('\n')
  const remove = new Set(before.removalLines)
  const next = lines.filter((_, i) => !remove.has(i)).join('\n')
  const after = inspectProfileText(next)
  if (!after.clean || after.duplicates.length > 0) {
    copyFileSync(backupPath, profilePath)
    return { ok: false, changed: false, error: 'проверка после правки не прошла — откат из бэкапа', info: before }
  }
  writeFileSync(profilePath, next)
  return { ok: true, changed: true, removed: remove.size, backupPath, info: after }
}

export function rollbackHygiene({ profilePath = defaultProfile(), stamp, backupRoot = BACKUP_ROOT, confirm = false } = {}) {
  if (!confirm) return { ok: false, restored: false, error: 'нужно --confirm для отката' }
  if (!stamp || !/^[A-Za-z0-9._-]+$/.test(stamp)) return { ok: false, restored: false, error: 'нужен штамп' }
  const backupPath = join(backupRoot, stamp, 'cordis.patch.yml')
  if (!existsSync(backupPath)) return { ok: false, restored: false, error: 'нет бэкапа: ' + backupPath }
  copyFileSync(backupPath, profilePath)
  return { ok: true, restored: true, backupPath }
}

function parseArgs(argv) {
  const out = { mode: 'check', json: false, confirm: false, profilePath: defaultProfile(), backupRoot: BACKUP_ROOT, stamp: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--check') out.mode = 'check'
    else if (a === '--json') out.json = true
    else if (a === '--confirm') out.confirm = true
    else if (a === '--apply') out.mode = 'apply'
    else if (a === '--rollback') { out.mode = 'rollback'; out.stamp = argv[++i] || '' }
    else if (a === '--stamp') out.stamp = argv[++i] || ''
    else if (a === '--profile') out.profilePath = argv[++i] || out.profilePath
    else if (a === '--backup-root') out.backupRoot = argv[++i] || out.backupRoot
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/dsh-profile-hygiene.mjs [--check] [--json] | --apply --stamp <stamp> --confirm | --rollback <stamp> --confirm [--profile <файл>] [--backup-root <каталог>]')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  if (opts.mode === 'apply' || opts.mode === 'rollback') {
    const res = opts.mode === 'apply'
      ? applyHygiene({ profilePath: opts.profilePath, stamp: opts.stamp, backupRoot: opts.backupRoot, confirm: opts.confirm })
      : rollbackHygiene({ profilePath: opts.profilePath, stamp: opts.stamp, backupRoot: opts.backupRoot, confirm: opts.confirm })
    console.log(JSON.stringify(res, null, 2))
    return res.ok ? 0 : 1
  }
  if (!existsSync(opts.profilePath)) { console.error('нет профиля: ' + opts.profilePath); return 2 }
  const info = inspectProfileText(readFileSync(opts.profilePath, 'utf8'))
  if (opts.json) console.log(JSON.stringify(info, null, 2))
  else console.log(formatHygieneReport(info))
  return info.clean ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
