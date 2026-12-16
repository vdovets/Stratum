#!/usr/bin/env node
/**
 * @file scripts/scripts-catalog.mjs
 * @role Каталог всех файлов scripts/ и выключателей операционных скриптов:
 *       сканирует scripts/, infra/reglament/*.service, docs/scripts/switches.json
 *       и пишет docs/scripts/registry.json (источник страницы портала «Скрипты»).
 * @usage node scripts/scripts-catalog.mjs --check | --write
 * @invariants Без сети и модели; описание берётся из @role/первого комментария;
 *       тесты и помощники (scripts/lib, git-hooks) никогда не получают выключатель.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'docs', 'scripts', 'registry.json')

const LOCKED_TEST = /\.test\./
const LOCKED_PATH = /^scripts\/(lib|git-hooks)\//
const LOCKED_GUARD = /(^|[-_.])(check|guard|lint|verify|preflight|norma|watch|diet|cross-test)([-_.]|$)/
function isLocked(rel) {
  return LOCKED_TEST.test(rel) || LOCKED_PATH.test(rel) || LOCKED_GUARD.test(path.basename(rel))
}


function taskTitles(root) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'docs/tasks/registry.json'), 'utf8'))
    return new Map((raw.tasks || []).map((t) => [String(t.id), String(t.title || t.id)]))
  } catch {
    return new Map()
  }
}

function timerSwitches(root) {
  const titles = taskTitles(root)
  const dir = path.join(root, 'infra/reglament')
  let files = []
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.service')).sort()
  } catch {
    return []
  }
  const out = []
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8')
    const line = text.split(/\r?\n/).find((l) => /ExecStart=.*run\.sh\s+/.test(l))
    if (!line) continue
    const m = line.match(/run\.sh\s+([A-Za-z0-9_-]+)\s+(.*)$/)
    if (!m) continue
    const task = m[1]
    const command = m[2]
    const entry = (command.match(/scripts\/[A-Za-z0-9_./-]+\.(?:mjs|sh|js)/) || [])[0]
    if (!entry || !fs.existsSync(path.join(root, entry))) continue
    if (isLocked(entry)) continue
    out.push({
      id: 'timer:' + task,
      kind: 'таймер',
      title: titles.get(task) || task,
      entry,
      task,
    })
  }
  return out
}

export function buildSwitches(root = ROOT) {
  const manual = JSON.parse(fs.readFileSync(path.join(root, 'docs/scripts/switches.json'), 'utf8'))
  const all = [...manual, ...timerSwitches(root)]
  const seen = new Set()
  for (const s of all) {
    if (!s || typeof s.id !== 'string' || !s.id.trim()) throw new Error('выключатель без id')
    if (seen.has(s.id)) throw new Error('дубль выключателя: ' + s.id)
    seen.add(s.id)
    for (const k of ['kind', 'title', 'entry']) {
      if (!s[k] || typeof s[k] !== 'string') throw new Error(`${s.id}: пустое ${k}`)
    }
    if (isLocked(s.entry)) throw new Error(`${s.id}: выключатель для стража/теста запрещён (${s.entry})`)
  }
  return all.sort((a, b) => a.id.localeCompare(b.id))
}

function describe(file, text) {
  const lines = text.split(/\r?\n/).slice(0, 60)
  const role = lines.find((l) => /@role\s+/.test(l))
  if (role) return role.replace(/^.*@role\s+/, '').replace(/\s*\*\/\s*$/, '').trim().slice(0, 240)
  const comment = lines.find((l, i) => {
    if (i === 0 && l.startsWith('#!')) return false
    if (file.endsWith('.sh')) return /^#\s+\S/.test(l)
    return /^\/\/\s+\S/.test(l) || /^\s*\*\s+\S/.test(l)
  })
  if (!comment) return ''
  return comment
    .replace(/^\s*\/\/\s?/, '')
    .replace(/^\s*\*\s?/, '')
    .replace(/^#\s+/, '')
    .replace(/\s*\*\/\s*$/, '')
    .trim()
    .slice(0, 240)
}

function scriptKind(file) {
  if (file.endsWith('.mjs') || file.endsWith('.js') || file.endsWith('.cjs')) return 'node'
  if (file.endsWith('.sh')) return 'bash'
  if (file.endsWith('.ps1')) return 'powershell'
  if (file.endsWith('.json')) return 'json'
  return 'файл'
}

function walk(root, rel, out) {
  const dir = path.join(root, rel)
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue
    const childRel = rel ? path.join(rel, name) : name
    const abs = path.join(root, childRel)
    const st = fs.statSync(abs)
    if (st.isDirectory()) walk(root, childRel, out)
    else if (st.isFile()) out.push(childRel.replaceAll(path.sep, '/'))
  }
}

function groupOf(rel, switches) {
  if (LOCKED_TEST.test(rel)) return 'тест'
  if (LOCKED_PATH.test(rel)) return 'помощник'
  if (LOCKED_GUARD.test(path.basename(rel))) return 'страж'
  const kinds = new Set(switches.map((s) => s.kind))
  if (kinds.has('таймер')) return 'таймер'
  if (kinds.has('уведомление')) return 'уведомление'
  if (kinds.has('админ-операция')) return 'админ-операция'
  return 'скрипт'
}

export function buildRegistry(root = ROOT) {
  const switches = buildSwitches(root)
  const files = []
  walk(root, 'scripts', files)
  const scripts = files.map((rel) => {
    const text = fs.readFileSync(path.join(root, rel), 'utf8')
    const own = switches.filter((s) => s.entry === rel)
    const locked = isLocked(rel)
    return {
      path: rel,
      kind: scriptKind(rel),
      group: groupOf(rel, locked ? [] : own),
      desc: describe(rel, text) || (LOCKED_TEST.test(rel) ? 'тест' : ''),
      switchIds: locked ? [] : own.map((s) => s.id),
    }
  })
  const groups = [...new Set(scripts.map((s) => s.group))]
  return { version: 1, note: 'Генерируется scripts/scripts-catalog.mjs; выключатели — docs/scripts/switches.json + таймеры infra/reglament. Живое состояние — var/script-switches.json.', groups, switches, scripts }
}

export function renderRegistry(registry) {
  return JSON.stringify(registry, null, 2) + '\n'
}

function main(argv = process.argv.slice(2)) {
  const mode = argv[0]
  if (mode !== '--check' && mode !== '--write') {
    console.error('использование: node scripts/scripts-catalog.mjs --check | --write')
    process.exit(argv.length ? 1 : 0)
  }
  let registry
  try {
    registry = buildRegistry(ROOT)
  } catch (e) {
    console.error('✗ ' + e.message)
    process.exit(1)
  }
  const rendered = renderRegistry(registry)
  const summary = `${registry.scripts.length} скриптов, ${registry.switches.length} выключателей`
  if (mode === '--check') {
    if (!fs.existsSync(OUT)) {
      console.error('✗ нет docs/scripts/registry.json — выполните node scripts/scripts-catalog.mjs --write')
      process.exit(1)
    }
    if (fs.readFileSync(OUT, 'utf8') !== rendered) {
      console.error('✗ реестр скриптов устарел: выполните node scripts/scripts-catalog.mjs --write')
      process.exit(1)
    }
    console.log(`scripts-catalog: ${summary}, реестр актуален`)
    return
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, rendered)
  console.log(`scripts-catalog: записано ${summary} в docs/scripts/registry.json`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
