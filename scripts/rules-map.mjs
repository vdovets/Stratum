#!/usr/bin/env node
/**
 * @file scripts/rules-map.mjs
 * @role Карта правил: docs/rules/registry.json → таблица в docs/portal/rules.md.
 * @usage node scripts/rules-map.mjs --check | --write | --list | --query "<слово>"
 * @invariants Только читает реестр и страницу; --write правит только блок между
 *             маркерами rules-map в docs/portal/rules.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REG = path.join(ROOT, 'docs', 'rules', 'registry.json')
const PAGE = path.join(ROOT, 'docs', 'portal', 'rules.md')
const START = '<!-- rules-map:start -->'
const END = '<!-- rules-map:end -->'
const KINDS = new Set(['gh', 'script', 'test', 'manual'])
const KIND_LABEL = { gh: 'аудит', script: 'скрипт', test: 'тест', manual: 'manual' }

function inside(child, root) {
  const rel = path.relative(root, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function validate(data, root = ROOT) {
  const errors = []
  const rules = data && Array.isArray(data.rules) ? data.rules : null
  if (!rules) return ['в registry.json нет массива rules']
  const ids = new Set()
  for (const item of rules) {
    const id = item && item.id
    if (!id || !/^R-\d{2}$/.test(id)) {
      errors.push(`id «${id}» не в формате R-NN`)
      continue
    }
    if (ids.has(id)) errors.push(`дубль id: ${id}`)
    ids.add(id)
    if (typeof item.rule !== 'string' || item.rule.trim().length < 5) errors.push(`${id}: пустое rule`)
    if (!KINDS.has(item.kind)) errors.push(`${id}: kind «${item.kind}» вне gh/script/test/manual`)
    if (typeof item.doc !== 'string' || !item.doc.trim()) {
      errors.push(`${id}: пустое doc`)
    } else {
      const doc = path.resolve(root, item.doc)
      if (!inside(doc, root)) errors.push(`${id}: doc вне репозитория: ${item.doc}`)
      else if (!fs.existsSync(doc)) errors.push(`${id}: doc не найден: ${item.doc}`)
    }
    if (item.kind === 'gh') {
      if (!/^GH-\d{2}$/.test(String(item.check || ''))) errors.push(`${id}: gh-проверка не GH-NN`)
    } else if (item.kind === 'script' || item.kind === 'test') {
      if (typeof item.check !== 'string' || !item.check.trim()) {
        errors.push(`${id}: kind ${item.kind} без check`)
      } else {
        const file = path.resolve(root, item.check)
        if (!inside(file, root)) errors.push(`${id}: check вне репозитория: ${item.check}`)
        else if (!fs.existsSync(file)) errors.push(`${id}: check не найден: ${item.check}`)
      }
    }
  }
  return errors
}

/** Разобрать разделы AGENTS.md: заголовок ## и первый абзац под ним. */
export function parseAgents(text) {
  const sections = []
  let current = null
  let inCode = false
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim()
    if (line.startsWith('```')) { inCode = !inCode; continue }
    if (inCode) continue
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading) {
      current = { title: heading[1], lines: [] }
      sections.push(current)
      continue
    }
    if (current && line) current.lines.push(line)
  }
  return sections.map((s) => {
    const text = s.lines.join(' ').replace(/\s+/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    const gist = text.length > 260 ? text.slice(0, 257).trimEnd() + '…' : text
    return { title: s.title, gist }
  })
}

export function render(data, agents = []) {
  const rules = data.rules
  const counts = { gh: 0, script: 0, test: 0, manual: 0 }
  for (const r of rules) counts[r.kind] = (counts[r.kind] || 0) + 1
  const esc = (s) => String(s).replace(/\|/g, '\\|')
  const checkText = (r) => {
    if (r.kind === 'gh') return `${esc(r.check)} (аудит)`
    if (r.kind === 'manual') return 'manual (осознанно без проверки)'
    return '`' + esc(r.check) + '`'
  }
  const lines = [
    START,
    '## Карта правил (генерируется `scripts/rules-map.mjs`)',
    '',
    `Правил: ${rules.length} (аудит ${counts.gh}, скрипт ${counts.script}, тест ${counts.test}, manual ${counts.manual}). Источник — \`docs/rules/registry.json\`; обновить: \`node scripts/rules-map.mjs --write\`; проверить: \`node scripts/rules-map.mjs --check\` и \`node scripts/rules-check.mjs\`.`,
    '',
    '| ID | Правило | Вид | Проверка | Где описано |',
    '|---|---|---|---|---|',
  ]
  for (const r of rules) {
    lines.push(`| ${esc(r.id)} | ${esc(r.rule)} | ${KIND_LABEL[r.kind] || r.kind} | ${checkText(r)} | \`${esc(r.doc)}\` |`)
  }
  if (agents.length) {
    lines.push('', `## Правила в AGENTS.md (${agents.length} разделов, генерируется по файлу)`, '',
      '| Раздел | Суть | Где описано |', '|---|---|---|')
    for (const a of agents) {
      lines.push(`| ${esc(a.title)} | ${esc(a.gist || '—')} | \`AGENTS.md\` |`)
    }
  }
  lines.push(END)
  return lines.join('\n')
}

function load() {
  const raw = JSON.parse(fs.readFileSync(REG, 'utf8'))
  return raw && Array.isArray(raw.rules) ? raw : null
}

function loadAgents() {
  return parseAgents(fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8'))
}

function main() {
  const args = process.argv.slice(2)
  const data = load()
  const agents = loadAgents()
  const errors = data ? validate(data) : ['в registry.json нет массива rules']
  if (args[0] === '--check') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    if (!fs.existsSync(PAGE)) { console.error('✗ нет ' + PAGE); process.exit(1) }
    const page = fs.readFileSync(PAGE, 'utf8')
    const i = page.indexOf(START), j = page.indexOf(END)
    if (i < 0 || j < i) { console.error('✗ в docs/portal/rules.md нет маркеров rules-map'); process.exit(1) }
    if (page.slice(i, j + END.length) !== render(data, agents)) {
      console.error('✗ карта правил устарела: выполните node scripts/rules-map.mjs --write')
      process.exit(1)
    }
    console.log(`rules-map: ${data.rules.length} правил реестра + ${agents.length} разделов AGENTS, карта актуальна`)
  } else if (args[0] === '--write') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    let page = fs.readFileSync(PAGE, 'utf8')
    const block = render(data, agents)
    const i = page.indexOf(START), j = page.indexOf(END)
    if (i >= 0 && j > i) page = page.slice(0, i) + block + page.slice(j + END.length)
    else page = page.trimEnd() + '\n\n' + block + '\n'
    fs.writeFileSync(PAGE, page)
    console.log(`rules-map: записано ${data.rules.length} правил в docs/portal/rules.md`)
  } else if (args[0] === '--list') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    for (const r of data.rules) console.log(`${r.id} — ${r.rule} (${r.kind}: ${r.check ?? 'manual'})`)
  } else if (args[0] === '--query') {
    if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1) }
    const q = (args[1] || '').toLowerCase()
    const hits = data.rules.filter((r) => [r.id, r.rule, r.kind, r.check, r.doc].join(' ').toLowerCase().includes(q))
    if (!hits.length) { console.log('rules-map: не найдено'); process.exit(1) }
    for (const r of hits) console.log(`${r.id} — ${r.rule} → ${r.check || 'manual'}`)
  } else {
    console.log('Использование: node scripts/rules-map.mjs --check | --write | --list | --query "<слово>"')
    process.exit(args.length ? 1 : 0)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
