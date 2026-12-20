#!/usr/bin/env node
// context-budget — сколько токенов контекста стоит старт сессии и за что.
//
// Считает:
//   AGENTS.md — bytes / 3.8 (как страж в links-check);
//   каталог скиллов проекта — name + description (кап 100 симв., как в пресете
//   developer) / 3.8; описания длиннее 100 симв. и раздутый каталог — ошибка;
//   схему инструментов — из самого свежего request/header журналов сессий тем же
//   методом, что token-report --schema (JSON / 4): ядро и MCP по группам.
//
//   node scripts/context-budget.mjs
//   node scripts/context-budget.mjs --check
//   node scripts/context-budget.mjs --schema-file /tmp/schema.json
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import zlib from 'node:zlib'
import { TOOLS as GATEWAY_TOOLS } from '../infra/spiral-home/gateway/index.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BYTES_PER_TOKEN = 3.8
const SKILL_DESC_MAX = 100
const SKILL_CATALOG_MAX_CHARS = 800
const GATEWAY_TOKENS = Math.round(GATEWAY_TOOLS.reduce((n, tool) => n + JSON.stringify({
  name: `mcp__spiral_gateway__${tool.name}`, description: tool.description, parameters: tool.inputSchema,
}).length, 0) / 4)

export function parseSkill(file) {
  const text = readFileSync(file, 'utf8')
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!head) return null
  const name = (/^name:\s*(.+)$/m.exec(head[1]) || [])[1]?.trim() || ''
  const description = (/^description:\s*(.+)$/m.exec(head[1]) || [])[1]?.trim() || ''
  return { name, description }
}

export function skillsBudget(root = ROOT) {
  const dir = join(root, '.agents', 'skills')
  let names = []
  try { names = readdirSync(dir).sort() } catch { return { count: 0, chars: 0, tokens: 0, errors: [] } }
  const rows = []
  const errors = []
  for (const name of names) {
    const file = join(dir, name, 'SKILL.md')
    if (!existsSync(file)) continue
    const skill = parseSkill(file)
    if (!skill || !skill.name || !skill.description) {
      errors.push(`скилл ${name}: пустые name/description`)
      continue
    }
    if (skill.description.length > SKILL_DESC_MAX) {
      errors.push(`скилл ${name}: description ${skill.description.length} симв. > ${SKILL_DESC_MAX}`)
    }
    rows.push(`${skill.name} ${skill.description}`)
  }
  const chars = rows.reduce((n, line) => n + line.length, 0)
  if (chars > SKILL_CATALOG_MAX_CHARS) {
    errors.push(`каталог скиллов проекта ${chars} симв. > ${SKILL_CATALOG_MAX_CHARS}`)
  }
  return { count: rows.length, chars, tokens: Math.round(chars / BYTES_PER_TOKEN), errors }
}

export function latestHeaderInfo(sessionsRoot) {
  const root = sessionsRoot || process.env.DSH_SESSIONS_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  if (!existsSync(root)) return null
  let files = []
  const visit = (dir, depth = 0) => {
    if (depth > 3) return
    let entries = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) visit(path, depth + 1)
      else if (entry.name === 'session.v4.jsonl.zstd') files.push(path)
    }
  }
  visit(root)
  files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  // Не читаем весь архив (895+ журналов): свежий заголовок достаточно искать
  // среди 12 самых свежих файлов, внутри каждого — последний request/header.
  files = files.slice(0, 12)
  if (typeof zlib.zstdDecompressSync !== 'function') return null
  let best = null
  for (const file of files) {
    let text
    try { text = zlib.zstdDecompressSync(readFileSync(file)).toString('utf8') } catch { continue }
    for (const line of text.split('\n')) {
      let event
      try { event = JSON.parse(line) } catch { continue }
      if (event.type === 'request/header' && event.data?.header?.tools?.length) {
        const time = Number(event.time) || 0
        if (!best || time > best.time) best = { header: event.data.header, time, file }
      }
    }
  }
  return best
}

export function latestHeader(sessionsRoot) {
  return latestHeaderInfo(sessionsRoot)?.header || null
}

export function schemaTotals(header) {
  const groups = new Map()
  for (const tool of header?.tools || []) {
    const match = /^mcp__(.+?)__/.exec(tool.name)
    const key = match ? `mcp:${match[1]}` : `core:${tool.name}`
    const entry = groups.get(key) || { count: 0, chars: 0 }
    entry.count += 1
    entry.chars += JSON.stringify(tool).length
    groups.set(key, entry)
  }
  const servers = [...groups].map(([name, row]) => ({ name, count: row.count, tokens: Math.round(row.chars / 4) }))
  const mcp = servers.filter((row) => row.name.startsWith('mcp:')).reduce((n, row) => n + row.tokens, 0)
  const core = servers.filter((row) => row.name.startsWith('core:')).reduce((n, row) => n + row.tokens, 0)
  return { total: mcp + core, core, mcp, tools: header?.tools?.length || 0, groups: servers.length }
}

export function contextBudget({ root = ROOT, schemaFile = '', sessionsRoot = '' } = {}) {
  const agentsFile = join(root, 'AGENTS.md')
  const agentsBytes = existsSync(agentsFile) ? Buffer.byteLength(readFileSync(agentsFile, 'utf8'), 'utf8') : 0
  const agentsTokens = Math.round(agentsBytes / BYTES_PER_TOKEN)
  const skills = skillsBudget(root)
  let schema = null
  if (schemaFile && existsSync(schemaFile)) {
    try {
      const data = JSON.parse(readFileSync(schemaFile, 'utf8'))
      const servers = data?.schema?.servers || []
      const mcp = servers.filter((row) => String(row.name).startsWith('mcp:')).reduce((n, row) => n + (row.tokens || 0), 0)
      const core = servers.filter((row) => String(row.name).startsWith('core:')).reduce((n, row) => n + (row.tokens || 0), 0)
      schema = { total: data?.schema?.total ?? null, core, mcp, topOnly: servers.length, source: { file: schemaFile } }
    } catch { schema = null }
  } else {
    const info = latestHeaderInfo(sessionsRoot)
    if (info) {
      schema = schemaTotals(info.header)
      schema.source = {
        at: info.time ? new Date(info.time).toISOString() : null,
        session: basename(dirname(info.file)),
      }
    }
  }
  return {
    agents: { bytes: agentsBytes, tokens: agentsTokens },
    skills,
    schema,
    budget: {
      agents: agentsTokens,
      skills: skills.tokens,
      core: schema?.core || null,
      mcp: schema?.mcp || null,
      totalWithGateway: schema ? agentsTokens + skills.tokens + schema.core + GATEWAY_TOKENS : null,
    },
    errors: skills.errors,
  }
}

function main() {
  const argv = process.argv.slice(2)
  const schemaArgIndex = argv.indexOf('--schema-file')
  const schemaFile = schemaArgIndex >= 0 ? argv[schemaArgIndex + 1] || '' : ''
  const sessionsArgIndex = argv.indexOf('--sessions-dir')
  const sessionsRoot = sessionsArgIndex >= 0 ? argv[sessionsArgIndex + 1] || '' : ''
  const result = contextBudget({ schemaFile, sessionsRoot })
  if (argv.includes('--write-baseline')) {
    const file = join(ROOT, 'docs', 'tasks', 'savings-baseline.json')
    const base = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    base.newSessionPrompt = result.budget.totalWithGateway
    base.newSessionPromptAt = new Date().toISOString()
    base.newSessionPromptSource = 'scripts/context-budget.mjs'
    writeFileSync(file, JSON.stringify(base, null, 2) + '\n')
    console.log(`baseline: newSessionPrompt=${base.newSessionPrompt} → ${file}`)
  }
  if (argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`AGENTS.md: ${result.agents.bytes} байт ≈ ${result.agents.tokens} токенов`)
    console.log(`скиллы проекта: ${result.skills.count} шт., name+description ${result.skills.chars} симв. ≈ ${result.skills.tokens} токенов (кап описания ${SKILL_DESC_MAX}, каталог ≤ ${SKILL_CATALOG_MAX_CHARS})`)
    if (result.schema) {
      console.log(`схема инструментов (свежий request/header): ${result.schema.tools} инструментов, ядро ${result.schema.core} токенов, MCP ${result.schema.mcp} токенов`)
      if (result.schema.source?.at) console.log(`источник схемы: ${result.schema.source.at} · ${result.schema.source.session}`)
      console.log(`бюджет с MCP-шлюзом ${GATEWAY_TOKENS}: AGENTS ${result.budget.agents} + скиллы ${result.budget.skills} + ядро ${result.budget.core} + MCP ${GATEWAY_TOKENS} ≈ ${result.budget.totalWithGateway} токенов`)
    } else {
      console.log('схема инструментов: передайте --schema-file <token-report --json> или откройте каталог сессий')
    }
    for (const error of result.errors) console.error('ошибка: ' + error)
  }
  if (argv.includes('--check') && result.errors.length) return 1
  return 0
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) process.exit(main())
