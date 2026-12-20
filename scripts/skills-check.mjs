#!/usr/bin/env node
/**
 * @file scripts/skills-check.mjs
 * @role Статическая проверка `.agents/skills/<имя>/SKILL.md`: фронтматтер читается
 *       без зависимостей так строго, как его читает `dsh-skill-filesystem`.
 *       Ловит дубли ключей, неэкранированные `: ` в скалярах, пустые name/description,
 *       name != каталог, description > 100 симв., нестроковый whenToUse (0 ИИ, 0 сети).
 * @usage node scripts/skills-check.mjs [--root <dir>] [--json]
 * @exports validateSkillText, checkSkills
 * @invariants Только читает файлы; код возврата 0 — чисто, 1 — ошибки, 2 — аргументы.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/
const KEYS = new Set(['name', 'description', 'whenToUse'])
const DESC_MAX = 100

function scalar(value) {
  const v = String(value).trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1)
  if (/^[|>][-+]?$/.test(v)) return ''
  return v
}

/** Разбор фронтматтера и проверки. Возвращает { ok, errors, meta }. */
export function validateSkillText(text, { dirName = '' } = {}) {
  const errors = []
  const raw = String(text || '')
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)
  if (!m) return { ok: false, errors: ['нет YAML-фронтматтера'], meta: {} }
  const data = {}
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const kv = /^([A-Za-z0-9_-]+):(.*)$/.exec(line)
    if (!kv) { errors.push(`не строка «ключ: значение»: ${line.slice(0, 60)}`); continue }
    const [, key, rest] = kv
    if (Object.hasOwn(data, key)) { errors.push(`дубль ключа «${key}»`); continue }
    if (!KEYS.has(key)) { errors.push(`неизвестный ключ «${key}»`); continue }
    const value = scalar(rest)
    const isQuoted = /^\s*["']/.test(rest)
    if (!isQuoted && value.includes(': ')) {
      errors.push(`ключ «${key}»: двоеточие в значении без кавычек (YAML сломается)`)
    }
    data[key] = value
  }
  if (!data.name) errors.push('нет name')
  else {
    if (!NAME_RE.test(data.name)) errors.push(`name «${data.name}» не kebab-case`)
    if (dirName && data.name !== dirName) errors.push(`name «${data.name}» != каталог «${dirName}»`)
  }
  if (!data.description) errors.push('нет description')
  else if (data.description.length > DESC_MAX) errors.push(`description ${data.description.length} симв. > ${DESC_MAX}`)
  if (data.whenToUse !== undefined && typeof data.whenToUse !== 'string') errors.push('whenToUse не строка')
  return { ok: errors.length === 0, errors, meta: data }
}

/** Проверить все SKILL.md в .agents/skills/ (root). */
export function checkSkills(root = ROOT) {
  const dir = join(root, '.agents', 'skills')
  const out = { root: dir, checked: 0, ok: true, errors: [], skills: [] }
  if (!existsSync(dir)) return { ...out, errors: [`нет каталога ${dir}`], ok: false }
  for (const name of readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    const file = join(dir, name, 'SKILL.md')
    if (!existsSync(file)) { out.errors.push(`скилл ${name}: нет SKILL.md`); continue }
    const res = validateSkillText(readFileSync(file, 'utf8'), { dirName: name })
    out.checked += 1
    if (!res.ok) {
      out.ok = false
      for (const err of res.errors) out.errors.push(`скилл ${name}: ${err}`)
    }
    out.skills.push({ name, ok: res.ok, description: res.meta.description || '' })
  }
  if (!out.checked) { out.ok = false; out.errors.push('скилы не найдены') }
  return out
}

function main(argv = process.argv.slice(2)) {
  const value = (flag, fallback = '') => {
    const i = argv.indexOf(flag)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/skills-check.mjs [--root <dir>] [--json]')
    return 0
  }
  const root = value('--root', ROOT)
  const res = checkSkills(root)
  if (argv.includes('--json')) console.log(JSON.stringify(res, null, 2))
  else if (res.ok) console.log(`скилы: ок (${res.checked})`)
  else for (const err of res.errors) console.log(`скил: ${err}`)
  return res.ok ? 0 : 1
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) process.exit(main())
