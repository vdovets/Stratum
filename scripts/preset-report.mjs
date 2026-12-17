#!/usr/bin/env node
// preset-report — цена пресетов Spiral UI в токенах схемы инструментов.
//
// Считает по одному и тому же методу, что token-report --schema: JSON схемы
// инструмента / 4. Схемы берутся из установленного tool-catalog DSH
// (JSON.stringify({name, description, parameters})), MCP-шлюз — из
// infra/spiral-home/gateway/index.mjs. Оценка, не живой замер сессии:
// после включения патча в профиль сверить `node scripts/token-report.mjs --schema`.
//
//   node scripts/preset-report.mjs --write   # обновить presets/catalog.json
//   node scripts/preset-report.mjs --check   # проверить, что каталог совпадает
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TOOLS as GATEWAY_TOOLS } from '../infra/spiral-home/gateway/index.mjs'
import { buildMemorySearchDefinition } from '../infra/dsh-memory-local/index.js'
import { DEFAULT_HOT, effectiveHot, readTweaks } from '../infra/dsh-deferred-tools/index.js'

/** Схема инструмента memory_search (свой плагин) — считается тем же методом /4. */
const MEMORY_TOOL = (() => {
  const def = buildMemorySearchDefinition({ root: '/workspace' })
  return { name: def.name, description: def.description, parameters: def.parameters }
})()

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PRESETS_DIR = join(ROOT, 'infra', 'spiral-home', 'presets')
const CATALOG = join(PRESETS_DIR, 'catalog.json')

function dshRoot() {
  const candidates = [
    process.env.DSH_ROOT,
    '/usr/local/lib/node_modules/@deepseek-ai/dsh',
    join(ROOT, 'node_modules', '@deepseek-ai', 'dsh'),
  ].filter(Boolean)
  return candidates.find((dir) => existsSync(join(dir, 'docs', 'tool-catalog.md')))
}

function parseToolCatalog(text) {
  const tools = new Map()
  let pkg = null
  let current = null
  let desc = []
  let json = null
  for (const line of text.split('\n')) {
    const h2 = /^## `([^`]+)`/.exec(line)
    if (h2) { pkg = h2[1]; current = null; continue }
    const h3 = /^### `([^`]+)`/.exec(line)
    if (h3) {
      if (current && json) addTool(tools, pkg, current, desc, json)
      current = h3[1]; desc = []; json = null; continue
    }
    if (!current) continue
    if (line.startsWith('```json')) { json = ''; continue }
    if (json !== null) {
      if (line.startsWith('```')) { addTool(tools, pkg, current, desc, json); json = null; continue }
      json += line + '\n'
      continue
    }
    if (line.startsWith('Source:') || line.startsWith('<a id=')) continue
    if (line.trim()) desc.push(line.trim())
  }
  if (current && json) addTool(tools, pkg, current, desc, json)
  return tools
}

function addTool(tools, pkg, name, desc, jsonText) {
  if (!pkg) return
  let parameters
  try { parameters = JSON.parse(jsonText) } catch { return }
  const description = desc.join('\n\n')
  const list = tools.get(pkg) || []
  list.push({ name, description, parameters })
  tools.set(pkg, list)
}

export function parsePresetFile(file) {
  const text = readFileSync(join(PRESETS_DIR, file), 'utf8')
  const lines = text.split('\n')
  const entries = []
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)- id:\s*(\S+)/.exec(lines[i])
    if (!m) continue
    const indent = m[1].length
    const block = []
    for (let j = i; j < lines.length; j += 1) {
      if (j > i) {
        const next = /^(\s*)- id:/.exec(lines[j])
        if (next && next[1].length <= indent) break
      }
      block.push(lines[j])
    }
    const body = block.join('\n')
    const nameLine = block.find((line) => /^\s+name:/.test(line))
    const nameMatch = nameLine && /name:\s*['"]?([^'"\s]+)['"]?/.exec(nameLine)
    if (!nameMatch) continue
    const name = nameMatch[1]
    if (name === 'cordis:group') continue
    const disabledWinOnly = /disabled:\s*!!js process\.platform !== 'win32'/.test(body)
    const disabledOther = /disabled:\s*!!js process\.platform === 'win32'/.test(body)
    if (process.platform !== 'win32' && disabledWinOnly) continue
    if (process.platform === 'win32' && disabledOther) continue
    const toolName = (/toolName:\s*(\S+)/.exec(body) || [])[1]
    const applyPatch = /applyPatch:\s*true/.test(body)
    const interrupt = !/interrupt:\s*false/.test(body)
    entries.push({ id: m[2], name, toolName, applyPatch, interrupt })
  }
  const header = {
    id: (/^\s{8}id:\s*(\S+)/m.exec(text) || [])[1] || '',
    name: (/^\s{8}name:\s*(.+)$/m.exec(text) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '',
    description: (/^\s{8}description:\s*(.+)$/m.exec(text) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '',
    order: Number((/^\s{8}order:\s*(\d+)/m.exec(text) || [])[1] || 0),
  }
  return { file, header, entries }
}

export function pluginTools(entry, catalog) {
  const pkgTools = catalog.get(entry.name) || []
  if (entry.name === '@deepseek-ai/dsh-tool-fs') {
    return pkgTools.filter((tool) => tool.name !== 'apply_patch' || entry.applyPatch)
  }
  if (entry.name === '@deepseek-ai/dsh-tool-subagent-control' && entry.interrupt === false) {
    return pkgTools.filter((tool) => tool.name !== 'interrupt_agent')
  }
  if (entry.name === '@deepseek-ai/dsh-tool-subagent') {
    if (entry.toolName === 'subagent_fork') {
      const base = pkgTools.find((tool) => tool.name === 'subagent') || pkgTools[0]
      return base ? [{ ...base, name: 'subagent_fork' }] : []
    }
    return pkgTools
  }
  if (entry.name === '@deepseek-ai/dsh-mcp-client') {
    return GATEWAY_TOOLS.map((tool) => ({
      name: `mcp__spiral_gateway__${tool.name}`,
      description: tool.description,
      parameters: tool.inputSchema,
    }))
  }
  if (entry.name === '@stratum/memory-local') return [MEMORY_TOOL]
  return pkgTools
}

export function measure({ catalog } = {}) {
  const dsh = dshRoot()
  if (!dsh) throw new Error('не найден DSH tool-catalog; задайте DSH_ROOT')
  const tools = catalog || parseToolCatalog(readFileSync(join(dsh, 'docs', 'tool-catalog.md'), 'utf8'))
  const files = readdirSync(PRESETS_DIR).filter((name) => name.endsWith('.patch.yml')).sort()
  const presets = []
  for (const file of files) {
    const parsed = parsePresetFile(file)
    const seen = new Set()
    const toolRows = []
    for (const entry of parsed.entries) {
      for (const tool of pluginTools(entry, tools)) {
        if (seen.has(tool.name)) continue
        seen.add(tool.name)
        toolRows.push(tool)
      }
    }
    const chars = toolRows.reduce((n, tool) => n + JSON.stringify(tool).length, 0)
    presets.push({
      id: parsed.header.id,
      name: parsed.header.name,
      description: parsed.header.description,
      order: parsed.header.order,
      tokens: Math.round(chars / 4),
      tools: toolRows.length,
      mcp: parsed.entries.some((entry) => entry.name === '@deepseek-ai/dsh-mcp-client'),
      file,
    })
  }
  presets.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  return {
    schema: 1,
    method: 'tool-catalog DSH JSON.stringify({name,description,parameters})/4 + gateway schema; Linux; оценка',
    presets,
  }
}

/** Проверка видимой схемы против полного allow: Flash — hot-list + tool_search, иначе весь allow (минус read_image). */
export function judgeVisible({ expected, names, model = '', provider = '' }) {
  const expectedSet = expected instanceof Set ? expected : new Set(expected)
  const have = new Set(names)
  const missing = [...expectedSet].filter((name) => !have.has(name))
  const extra = names.filter((name) => !expectedSet.has(name))
  const isFlash = String(model) === 'deepseek-flash' && String(provider || 'deepseek-official') === 'deepseek-official'
  const missingReadImage = missing.filter((name) => name === 'read_image')
  const hiddenOther = missing.filter((name) => name !== 'read_image' && name !== 'tool_search')
  const hot = ['tool_search', ...effectiveHot(DEFAULT_HOT, readTweaks(ROOT))]
  const expectedHot = hot.filter((name) => expectedSet.has(name))
  const missingHot = expectedHot.filter((name) => !have.has(name))
  const ok = extra.length === 0 && (isFlash
    ? missingHot.length === 0 && expectedSet.has('memory_search')
    : hiddenOther.length === 0)
  return {
    ok,
    missing,
    extra,
    hidden: missing.length,
    missingReadImage,
    hiddenOther,
    expectedHot,
    missingHot,
    toolSearch: have.has('tool_search'),
    memorySearchAllowed: expectedSet.has('memory_search'),
    memorySearchVisible: have.has('memory_search'),
  }
}

/** Все session.v4.jsonl.zstd под каталогом сессий (рекурсивно). */
function sessionFiles(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sessionFiles(full))
    else if (entry.name === 'session.v4.jsonl.zstd') out.push(full)
  }
  return out
}

/** Последняя живая шапка сессии «Замер пресета <id>» против ожидаемого набора allow. */
export function probeSessions({ sessionsDir, catalog } = {}) {
  const dsh = dshRoot()
  if (!dsh) throw new Error('не найден DSH tool-catalog; задайте DSH_ROOT')
  const tools = catalog || parseToolCatalog(readFileSync(join(dsh, 'docs', 'tool-catalog.md'), 'utf8'))
  const dir = sessionsDir || process.env.DSH_SESSIONS_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  const expected = new Map()
  for (const file of readdirSync(PRESETS_DIR).filter((name) => name.endsWith('.patch.yml')).sort()) {
    const parsed = parsePresetFile(file)
    const names = new Set()
    for (const entry of parsed.entries) for (const tool of pluginTools(entry, tools)) names.add(tool.name)
    names.add('tool_search')
    expected.set(parsed.header.id, { names, file })
  }
  const latest = new Map()
  let latestMem = null
  for (const file of sessionFiles(dir)) {
    let text
    try { text = zstdDecompressSync(readFileSync(file)).toString('utf8') } catch { continue }
    let preset = null, title = '', header = null, firstTime = 0
    let memSearchCalled = false, memSearchDoc = false
    for (const line of text.split('\n')) {
      if (!line) continue
      let event
      try { event = JSON.parse(line) } catch { continue }
      if (event.type === 'session') preset = event.agentPreset || null
      if (event.type === 'session/title') title = event.data && event.data.title || ''
      if (event.type === 'request/header' && header === null) {
        header = event.data && event.data.header
        firstTime = event.time || 0
      }
      if (event.type === 'tool/call' && event.data && event.data.name === 'memory_search') memSearchCalled = true
      if (event.type === 'tool/result' && JSON.stringify(event.data || {}).includes('docs/offsite-backup.md')) memSearchDoc = true
    }
    if (title.startsWith('Проверка memory_search')) {
      const mtime = statSync(file).mtimeMs
      if (!latestMem || mtime > latestMem.mtime) latestMem = { file, mtime, title, called: memSearchCalled, foundDoc: memSearchDoc }
    }
    if (!preset || !header || !Array.isArray(header.tools)) continue
    if (!title.startsWith(`Замер пресета ${preset}`)) continue
    const prev = latest.get(preset)
    const mtime = statSync(file).mtimeMs
    if (!prev || mtime > prev.mtime) latest.set(preset, { file, mtime, preset, title, header, firstTime })
  }
  const rows = []
  for (const [id, expect] of [...expected.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const found = latest.get(id)
    if (!found) { rows.push({ id, ok: false, error: 'нет сессии «Замер пресета …» с request/header', expected: expect.names.size }); continue }
    const names = found.header.tools.map((tool) => tool.name).filter(Boolean)
    const chars = found.header.tools.reduce((n, tool) => n + JSON.stringify(tool).length, 0)
    const model = String(found.header.config && found.header.config.model || '')
    const judge = judgeVisible({ expected: expect.names, names, model, provider: String(found.header.config && found.header.config.provider || '') })
    rows.push({
      id,
      ok: judge.ok,
      model,
      tools: names.length,
      tokens: Math.round(chars / 4),
      expected: expect.names.size,
      hidden: judge.hidden,
      memorySearchAllowed: judge.memorySearchAllowed,
      memorySearchVisible: judge.memorySearchVisible,
      toolSearch: judge.toolSearch,
      file: found.file,
      title: found.title,
      missing: judge.missing,
      extra: judge.extra,
      missingReadImage: judge.missingReadImage,
      missingHot: judge.missingHot,
    })
  }
  const memorySearchLive = latestMem
    ? { ok: latestMem.called && latestMem.foundDoc, file: latestMem.file, title: latestMem.title, called: latestMem.called, foundDoc: latestMem.foundDoc }
    : { ok: false, error: 'нет сессии «Проверка memory_search …»' }
  return { sessionsDir: dir, presets: rows, memorySearchLive, ok: rows.every((row) => row.ok) && memorySearchLive.ok }
}

function main() {
  const args = process.argv.slice(2)
  if (args.includes('--probe')) {
    const i = args.indexOf('--sessions-dir')
    const out = probeSessions({ sessionsDir: i >= 0 ? args[i + 1] : undefined })
    if (args.includes('--json')) { console.log(JSON.stringify(out, null, 2)); return out.ok ? 0 : 1 }
    for (const row of out.presets) {
      if (row.error) console.log(`${row.id}: ошибка — ${row.error} (ожидалось ${row.expected})`)
      else console.log(`${row.id}: видно ${row.tools}/${row.expected} (${row.model || '?'}), ≈${row.tokens} токенов, tool_search ${row.toolSearch ? 'да' : 'нет'}, memory_search ${row.memorySearchAllowed ? (row.memorySearchVisible ? 'видно' : 'через tool_search') : 'нет'}, скрыто ${row.hidden}, ${row.ok ? 'сходится' : 'РАСХОЖДЕНИЕ missing=' + row.missing.join(',') + ' missingHot=' + (row.missingHot || []).join(',') + ' extra=' + row.extra.join(',')} [${row.title}] ${row.file}`)
    }
    if (out.memorySearchLive && out.memorySearchLive.error) console.log(`memory_search live: ошибка — ${out.memorySearchLive.error}`)
    else console.log(`memory_search live: ${out.memorySearchLive.ok ? 'проверено через tool_search' : 'РАСХОЖДЕНИЕ'} (${out.memorySearchLive.called ? 'вызов был' : 'вызова нет'}, ${out.memorySearchLive.foundDoc ? 'docs/offsite-backup.md найден' : 'док не найден'}) [${out.memorySearchLive.title}] ${out.memorySearchLive.file}`)
    console.log(out.ok ? 'проба пресетов: сходится' : 'проба пресетов: есть расхождения — примените патчи и рестартуйте DSH')
    return out.ok ? 0 : 1
  }
  const result = measure()
  const text = JSON.stringify(result, null, 2) + '\n'
  if (args.includes('--write')) {
    writeFileSync(CATALOG, text)
    for (const row of result.presets) console.log(`${row.id}: ${row.tokens} токенов, инструментов ${row.tools}, MCP ${row.mcp ? 'да' : 'нет'}`)
    return 0
  }
  if (args.includes('--check')) {
    if (!existsSync(CATALOG)) { console.error('нет presets/catalog.json — запустите --write'); return 1 }
    const current = readFileSync(CATALOG, 'utf8')
    if (current !== text) { console.error('presets/catalog.json устарел — запустите node scripts/preset-report.mjs --write'); return 1 }
    console.log(`цены пресетов: сходится (${result.presets.length})`)
    return 0
  }
  console.log(text)
  return 0
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) process.exit(main())
