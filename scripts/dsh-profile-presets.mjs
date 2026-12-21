#!/usr/bin/env node
/**
 * @file scripts/dsh-profile-presets.mjs
 * @role Вставка патчей пресетов Spiral UI в живой `cordis.patch.yml` профиля DSH:
 *       `--check` (dry-run), `--apply` (бэкап → запись → проверка → авто-откат),
 *       `--rollback` (последний бэкап или `--bak <файл>`). Рестарт DSH — отдельно
 *       скриптом `scripts/dsh-restart-guard.mjs` (fail-closed, `--apply`).
 * @exports sections, presetIdOf, applyPresets, validatePresets, parseProfileYaml,
 *          loadPresets, rollback, main
 *
 * Почему текстом: живой профиль содержит теги `!!js`, которые обычный js-yaml не
 * читает; замена секций по границам YAML-списка не трогает чужой YAML (как в
 * infra/dsh-laptop/patch-merge.mjs). Проверка YAML — с типом `!!js`, если js-yaml
 * найден; иначе структурная проверка (без сети и без новых зависимостей).
 *
 * Использование:
 *   node scripts/dsh-profile-presets.mjs --check
 *   node scripts/dsh-profile-presets.mjs --apply
 *   node scripts/dsh-profile-presets.mjs --rollback [--bak <файл>]
 *   опции: --profile <файл cordis.patch.yml> --presets-dir <каталог пресетов>
 *
 * Коды: 0 — ок (актуально / записано / откатано); 1 — нужны изменения (`--check`),
 *       ошибка структуры или откат после неудачной проверки; 2 — аргументы/нет файла.
 * Секреты не читаются и не печатаются.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PRESETS_DIR = path.join(ROOT, 'infra', 'spiral-home', 'presets')
const ORDER = ['minimum', 'admin', 'mail', 'planner', 'developer']
const PATCH_SUFFIX = '.patch.yml'

/** Профиль по умолчанию: env DSH_PROFILE_DIR/DSH_PROFILE/DSH_HOME, иначе ~/.dsh/profiles/web. */
export function defaultProfile() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const profile = process.env.DSH_PROFILE || 'web'
  const dir = process.env.DSH_PROFILE_DIR || path.join(home, 'profiles', profile)
  return path.join(dir, 'cordis.patch.yml')
}

/** Верхний элемент YAML-списка начинается строкой `- …` без отступа. */
function isTopLevelItem(line) {
  return /^-( |$)/.test(line)
}

/**
 * Секции верхнего уровня профиля: заголовочные комментарии непосредственно над
 * элементом + строки элемента до последней значимой строки. Пустые строки и
 * комментарии перед следующим элементом в секцию не входят.
 */
export function sections(lines) {
  const starts = []
  for (let i = 0; i < lines.length; i += 1) if (isTopLevelItem(lines[i])) starts.push(i)
  return starts.map((s, k) => {
    const next = k + 1 < starts.length ? starts[k + 1] : lines.length
    let end = next - 1
    while (end > s && (lines[end].trim() === '' || lines[end].startsWith('#'))) end -= 1
    let start = s
    while (start > 0 && lines[start - 1].startsWith('#')) start -= 1
    const prevEnd = k > 0 ? starts[k - 1] : -1
    if (start <= prevEnd) start = s
    return { start, item: s, end }
  })
}

/** id пресета по строке `- id: preset-<id>` внутри секции; иначе пусто. */
export function presetIdOf(lines, section) {
  for (let i = section.start; i <= section.end; i += 1) {
    const m = /^\s*-\s+id:\s*preset-([A-Za-z0-9_-]+)\s*$/.exec(lines[i])
    if (m) return m[1]
  }
  return ''
}

function orderIndex(id) {
  const i = ORDER.indexOf(id)
  return i === -1 ? ORDER.length : i
}

function sortIds(ids) {
  return [...ids].sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b))
}

/**
 * Новый текст профиля: найденные секции пресетов заменяются патчами целиком
 * (вместе с их заголовочными комментариями), отсутствующие добавляются в конец
 * с пустой строкой-разделителем. Дубликат пресета в профиле — ошибка.
 */
export function applyPresets(profileText, presets) {
  const source = String(profileText ?? '')
  const byId = new Map(presets.map((p) => [p.id, p]))
  const lines = source.split('\n')
  const targets = new Map()
  for (const sec of sections(lines)) {
    const id = presetIdOf(lines, sec)
    if (!id || !byId.has(id)) continue
    if (targets.has(id)) {
      throw new Error(`в профиле несколько секций preset-${id} — уберите дубликат вручную`)
    }
    targets.set(id, sec)
  }
  const replaced = []
  const out = lines.slice()
  const ordered = [...targets.entries()].sort((a, b) => b[1].start - a[1].start)
  for (const [id, sec] of ordered) {
    const text = byId.get(id).text.replace(/\s+$/, '').split('\n')
    out.splice(sec.start, sec.end - sec.start + 1, ...text)
    replaced.push(id)
  }
  const missing = presets.filter((p) => !targets.has(p.id))
  if (!replaced.length && !missing.length) return { text: source, replaced: [], inserted: [] }
  let next = out.join('\n').replace(/\s+$/, '')
  if (missing.length) {
    const add = sortIds(missing.map((p) => p.id))
      .map((id) => byId.get(id).text.replace(/\s+$/, ''))
      .join('\n\n')
    next = (next ? `${next}\n\n` : '') + add
  }
  return {
    text: `${next}\n`,
    replaced: sortIds(replaced),
    inserted: sortIds(missing.map((p) => p.id)),
  }
}

/** js-yaml ищем рядом с профилем, в установке DSH или в cwd (как rotate-mcp-tokens.mjs). */
function loadYaml(profileDir) {
  const require = createRequire(import.meta.url)
  const roots = [
    path.join(profileDir, 'node_modules'),
    '/usr/local/lib/node_modules/@deepseek-ai/dsh',
    process.cwd(),
  ]
  for (const root of roots) {
    try {
      return require(require.resolve('js-yaml', { paths: [root] }))
    } catch {
      // следующая догадка
    }
  }
  return undefined
}

/** Разбор профиля с типом `!!js` (Cordis-выражения): `{ status, error }`. */
export function parseProfileYaml(text, profileDir = path.dirname(defaultProfile())) {
  const yaml = loadYaml(profileDir)
  if (yaml === undefined) return { status: 'skipped', error: '' }
  try {
    const jsType = new yaml.Type('tag:yaml.org,2002:js', {
      kind: 'scalar',
      construct: (data) => String(data),
    })
    const schema = yaml.DEFAULT_SCHEMA.extend([jsType])
    const doc = yaml.load(text, { schema })
    if (!Array.isArray(doc)) return { status: 'error', error: 'корень профиля — не YAML-список' }
    return { status: 'ok', error: '' }
  } catch (error) {
    return { status: 'error', error: String(error.message || error).split('\n')[0] }
  }
}

/** Проверка результата: каждый пресет ровно один раз и YAML разбирается. */
export function validatePresets(text, presets, profileDir) {
  const errors = []
  const lines = text.split('\n')
  const seen = new Map()
  for (const sec of sections(lines)) {
    const id = presetIdOf(lines, sec)
    if (id) seen.set(id, (seen.get(id) || 0) + 1)
  }
  for (const p of presets) {
    const n = seen.get(p.id) || 0
    if (n !== 1) errors.push(`preset-${p.id}: секций ${n} вместо 1`)
  }
  const yaml = parseProfileYaml(text, profileDir)
  if (yaml.error) errors.push(`YAML: ${yaml.error}`)
  return { ok: errors.length === 0, errors, yaml: yaml.status }
}

/** Читает и проверяет патчи пресетов из каталога; порядок — как в каталоге (ORDER). */
export function loadPresets(presetsDir = PRESETS_DIR) {
  if (!fs.existsSync(presetsDir)) throw new Error(`нет каталога пресетов: ${presetsDir}`)
  const files = fs.readdirSync(presetsDir).filter((name) => name.endsWith(PATCH_SUFFIX))
  if (!files.length) throw new Error(`в ${presetsDir} нет *.patch.yml`)
  const presets = files.map((file) => {
    const id = file.slice(0, -PATCH_SUFFIX.length)
    const text = fs.readFileSync(path.join(presetsDir, file), 'utf8')
    const lines = text.split('\n')
    const hasInsert = lines.some((line) => line === '- insert:')
    const idRow = lines.some((line) => new RegExp(`^\\s*-\\s+id:\\s*preset-${id}\\s*$`).test(line))
    const hasAgentPreset = text.includes('@deepseek-ai/dsh-agent-preset')
    const configId = new RegExp(`^\\s+id:\\s*${id}\\s*$`, 'm').test(text)
    if (!hasInsert || !idRow || !hasAgentPreset || !configId) {
      throw new Error(`патч пресета ${file} не похож на @deepseek-ai/dsh-agent-preset с id: ${id}`)
    }
    return { id, file, text }
  })
  return sortIds(presets.map((p) => p.id)).map((id) => presets.find((p) => p.id === id))
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

function writePrivate(file, text, mode) {
  fs.writeFileSync(file, text, { mode, flag: 'wx' })
}

/** Бэкап с уникальным именем `cordis.patch.yml.bak-presets-<stamp>` (права 600). */
export function backupProfile(profile, text) {
  const base = `${profile}.bak-presets-${stamp()}`
  let file = base
  for (let i = 2; fs.existsSync(file); i += 1) file = `${base}-${i}`
  writePrivate(file, text, 0o600)
  return file
}

/** Запись профиля через tmp + rename с сохранением прав исходного файла. */
function writeProfile(profile, text) {
  const mode = fs.existsSync(profile) ? fs.statSync(profile).mode & 0o777 : 0o644
  const tmp = `${profile}.tmp-presets-${process.pid}`
  fs.writeFileSync(tmp, text, { mode })
  fs.renameSync(tmp, profile)
}

function latestBackup(profile) {
  const dir = path.dirname(profile)
  const prefix = `${path.basename(profile)}.bak-presets-`
  let names = []
  try {
    names = fs.readdirSync(dir).filter((name) => name.startsWith(prefix))
  } catch {
    return ''
  }
  if (!names.length) return ''
  names.sort()
  return path.join(dir, names[names.length - 1])
}

function formatPlan(result, presets, yamlStatus) {
  const lines = []
  if (!result.replaced.length && !result.inserted.length) {
    lines.push('профиль уже содержит все пресеты — изменений нет')
  } else {
    if (result.replaced.length) lines.push(`заменить: ${result.replaced.map((id) => `preset-${id}`).join(', ')}`)
    if (result.inserted.length) lines.push(`вставить: ${result.inserted.map((id) => `preset-${id}`).join(', ')}`)
  }
  lines.push(`пресетов в каталоге: ${presets.length} (${presets.map((p) => p.id).join(', ')})`)
  lines.push(`YAML: ${yamlStatus === 'ok' ? 'разбирается' : yamlStatus === 'skipped' ? 'проверка пропущена (js-yaml не найден)' : 'ошибка'}`)
  return lines
}

function rollback(profile, bak, presets) {
  const from = bak || latestBackup(profile)
  if (!from) return { code: 2, message: `нет бэкапа ${path.basename(profile)}.bak-presets-*` }
  if (!fs.existsSync(from)) return { code: 2, message: `нет файла бэкапа: ${from}` }
  const text = fs.readFileSync(from, 'utf8')
  const yaml = parseProfileYaml(text, path.dirname(profile))
  if (yaml.error) return { code: 1, message: `бэкап не разбирается как YAML: ${yaml.error}` }
  if (presets && presets.length) {
    const check = validatePresets(text, [], path.dirname(profile))
    if (!check.ok) return { code: 1, message: `бэкап не прошёл проверку: ${check.errors.join('; ')}` }
  }
  writeProfile(profile, text)
  return { code: 0, message: `откатано из ${from}` }
}

function usage() {
  return [
    'использование: node scripts/dsh-profile-presets.mjs --check | --apply | --rollback [--bak <файл>]',
    '  --profile <файл>      cordis.patch.yml (по умолчанию $DSH_PROFILE_DIR/cordis.patch.yml)',
    '  --presets-dir <каталог> каталог *.patch.yml (по умолчанию infra/spiral-home/presets)',
    'коды: 0 — ок/актуально; 1 — нужны изменения или ошибка; 2 — аргументы/нет файла',
  ].join('\n')
}

export function main(argv = process.argv.slice(2)) {
  let mode = ''
  let profile = ''
  let presetsDir = PRESETS_DIR
  let bak = ''
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--check' || arg === '--apply' || arg === '--rollback') {
      if (mode) throw Object.assign(new Error('укажите один режим: --check, --apply или --rollback'), { code: 2 })
      mode = arg.slice(2)
    } else if (arg === '--profile') {
      profile = argv[++i] || ''
    } else if (arg === '--presets-dir') {
      presetsDir = argv[++i] || ''
    } else if (arg === '--bak') {
      bak = argv[++i] || ''
    } else if (arg === '--help' || arg === '-h') {
      console.log(usage())
      return 0
    } else {
      throw Object.assign(new Error(`неизвестный аргумент: ${arg}`), { code: 2 })
    }
  }
  profile = profile || defaultProfile()
  if (!mode) throw Object.assign(new Error('нужен режим: --check, --apply или --rollback'), { code: 2 })

  if (!fs.existsSync(profile)) {
    throw Object.assign(new Error(`нет профиля: ${profile}`), { code: 2 })
  }
  const current = fs.readFileSync(profile, 'utf8')

  if (mode === 'rollback') {
    const presets = fs.existsSync(path.join(presetsDir, 'catalog.json')) ? loadPresets(presetsDir) : []
    const r = rollback(profile, bak, presets)
    console.log(r.message)
    return r.code
  }

  const presets = loadPresets(presetsDir)
  const result = applyPresets(current, presets)
  const check = validatePresets(result.text, presets, path.dirname(profile))
  console.log(`профиль: ${profile}`)
  console.log(`каталог: ${presetsDir}`)
  for (const line of formatPlan(result, presets, check.yaml)) console.log(line)
  if (!check.ok) {
    for (const error of check.errors) console.error(`ОШИБКА: ${error}`)
    return 1
  }
  const changed = result.text !== current
  if (mode === 'check') {
    console.log(changed ? 'НУЖНО ПРИМЕНИТЬ: --apply (бэкап → запись → проверка)' : 'актуально: профиль совпадает с пресетами')
    return changed ? 1 : 0
  }

  if (!changed) {
    console.log('актуально: изменений нет, бэкап не нужен')
    return 0
  }
  const backup = backupProfile(profile, current)
  writeProfile(profile, result.text)
  const after = fs.readFileSync(profile, 'utf8')
  const verify = validatePresets(after, presets, path.dirname(profile))
  if (!verify.ok) {
    writeProfile(profile, current)
    console.error(`ОШИБКА: запись не прошла проверку (${verify.errors.join('; ')}), откат выполнен из ${backup}`)
    return 1
  }
  console.log(`записано; бэкап: ${backup}`)
  console.log('рестарт DSH — отдельно: node scripts/dsh-restart-guard.mjs (fail-closed, --apply)')
  console.log('важно: живой DSH перечитывает профиль без рестарта; старый код tool-restrict в процессе ломает session/create — применяйте при новом плагине или сразу рестартуйте DSH')
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`ошибка: ${error.message}`)
    process.exit(error.code === 2 ? 2 : 1)
  }
}
