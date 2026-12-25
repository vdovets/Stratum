#!/usr/bin/env node
/**
 * @file scripts/inventory.mjs
 * @role Inventory engine: scans the project, counts files by type, resolves
 *       PL entities from docs/recon/registry.md + real package.json, hashes files
 *       and modules, writes docs/recon/inventory.json and inventory-report.md.
 * @usage node scripts/inventory.mjs --write | --check | --json
 *        node scripts/inventory.mjs --root <dir> --out <file> --report <file>
 * @invariants Read-only for --check/--json; --write only writes the snapshot and
 *             report (no network, no secrets, no invented numbers).
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const SNAPSHOT = 'docs/recon/inventory.json'
export const REPORT = 'docs/recon/inventory-report.md'
const REGISTRY = 'docs/recon/registry.md'

const EXCLUDE_PREFIXES = [
  '.git', '.worktrees', '.agents/worktrees', 'node_modules', '.cache', 'var',
  'secrets', 'ops/ssh', 'docs/portal/html', 'infra/spiral-site/html',
  'docs/recon/inventory.json', 'docs/recon/inventory-report.md',
  '.tmp', 'archive', 'backups', 'inbox', 'projects/crypto/data', 'docs/portal/__pycache__',
  'journal/dist', 'journal/asset-version', 'journal/kuma.json', 'journal/status.json',
]
const EXCLUDE_BASENAMES = new Set(['.DS_Store', 'Thumbs.db'])

export function classify(path) {
  const p = String(path || '').replace(/\\/g, '/').toLowerCase()
  if (p.includes('/test/') || /\.test\.[a-z0-9]+$/.test(p) || p.startsWith('test/')) return 'tests'
  const ext = (p.match(/\.([a-z0-9]+)$/) || [])[1] || ''
  if (['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py'].includes(ext)) return 'code'
  if (ext === 'md') return 'docs'
  if (['sh', 'bash', 'ps1'].includes(ext)) return 'shell'
  if (['json', 'yml', 'yaml', 'toml', 'ini', 'conf', 'service', 'timer', 'env', 'gitignore', 'dockerignore', 'editorconfig'].includes(ext)) return 'config'
  if (['html', 'css', 'svg', 'png', 'ico', 'woff2', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'assets'
  if (['jsonl', 'csv', 'txt'].includes(ext)) return 'data'
  return 'other'
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function excluded(rel) {
  const p = rel.replace(/\\/g, '/')
  if (EXCLUDE_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix + '/'))) return true
  if (p.startsWith('docs/audit/') && p.endsWith('.jsonl')) return true
  return EXCLUDE_BASENAMES.has(p.split('/').pop())
}

function walk(root) {
  const files = []
  const visit = (dir, rel) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const r = rel ? `${rel}/${entry.name}` : entry.name
      if (excluded(r)) continue
      const abs = join(dir, entry.name)
      if (entry.isDirectory()) visit(abs, r)
      else if (entry.isFile()) files.push({ path: r, abs })
    }
  }
  visit(root, '')
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

function normalizeName(name) {
  return String(name || '').replace(/`/g, '').trim().replace(/^@stratum\//, '').toLowerCase()
}

export function parseRegistry(text) {
  const rows = []
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\|\s*([A-Z]{2}-\d+)\s*\|/)
    if (!m) continue
    const cols = line.split('|').map((c) => c.trim())
    const name = String(cols[2] || '').replace(/`/g, '').trim()
    rows.push({ id: m[1], name, version: cols[3] || '', status: cols[5] || '', raw: line })
  }
  return rows
}

export function scan(root) {
  let files = walk(root).map(({ path, abs }) => {
    const buf = readFileSync(abs)
    return { path, type: classify(path), bytes: buf.length, sha256: sha256(buf) }
  })
  const byType = {}
  const typeBytes = {}
  for (const file of files) {
    byType[file.type] = (byType[file.type] || 0) + 1
    typeBytes[file.type] = (typeBytes[file.type] || 0) + file.bytes
  }
  const totalBytes = files.reduce((n, f) => n + f.bytes, 0)
  const projectHash = sha256(Buffer.from(files.map((f) => `${f.path}:${f.sha256}\n`).join(''), 'utf8'))

  const registryPath = join(root, REGISTRY)
  const registryText = existsSync(registryPath) ? readFileSync(registryPath, 'utf8') : ''
  const rows = parseRegistry(registryText)
  const byName = new Map()
  for (const row of rows) {
    if (!row.id.startsWith('PL-')) continue
    const key = normalizeName(row.name)
    if (!byName.has(key)) byName.set(key, row)
  }
  const modules = []
  const matchedPl = new Set()
  const infra = join(root, 'infra')
  if (existsSync(infra)) {
    for (const entry of readdirSync(infra, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const pkgPath = join(infra, entry.name, 'package.json')
      if (!existsSync(pkgPath)) continue
      let pkg = {}
      try { pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) } catch { continue }
      const modPath = `infra/${entry.name}`
      const own = files.filter((f) => f.path === modPath || f.path.startsWith(modPath + '/'))
      const modHash = sha256(Buffer.from(own.map((f) => `${f.path}:${f.sha256}\n`).join(''), 'utf8'))
      const row = byName.get(normalizeName(pkg.name)) || byName.get(normalizeName(entry.name))
      modules.push({
        id: row ? row.id : '',
        name: pkg.name || entry.name,
        version: pkg.version || '',
        path: modPath,
        description: pkg.description || '',
        status: row ? row.status : '',
        files: own.length,
        bytes: own.reduce((n, f) => n + f.bytes, 0),
        hash: modHash,
        source: 'package',
      })
      if (row && row.id.startsWith('PL-')) matchedPl.add(row.id)
    }
  }
  for (const row of rows) {
    if (!row.id.startsWith('PL-') || matchedPl.has(row.id)) continue
    modules.push({
      id: row.id, name: row.name, version: row.version, path: '', description: '',
      status: row.status, files: 0, bytes: 0, hash: '', source: 'registry',
    })
  }
  modules.sort((a, b) => (a.id || 'ZZ').localeCompare(b.id || 'ZZ'))

  const entityByType = {}
  for (const row of rows) {
    const type = row.id.split('-')[0]
    entityByType[type] = (entityByType[type] || 0) + 1
  }
  let pages = 0
  try {
    const reg = JSON.parse(readFileSync(join(root, 'docs/portal/registry.json'), 'utf8'))
    pages = Array.isArray(reg.pages) ? reg.pages.length : 0
  } catch { /* honest zero */ }

  const snapshot = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    commit: snapshotCommit(root),
    totals: {
      files: files.length,
      bytes: totalBytes,
      byType,
      typeBytes,
      modules: modules.length,
      codeModules: modules.filter((m) => m.source === 'package').length,
      pages,
      entities: rows.length,
      entityByType,
      hash: projectHash,
    },
    modules,
    files,
  }
  return snapshot
}

function gitCommit(root) {
  try {
    const git = join(root, '.git')
    if (!existsSync(git)) return ''
    return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function gitOut(root, args) {
  try {
    if (!existsSync(join(root, '.git'))) return ''
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch { return '' }
}

/** Коммит снимка: в ветке фиксируем базу origin/main, чтобы squash не рождал сироту. */
export function snapshotCommit(root) {
  const head = gitOut(root, ['rev-parse', '--short', 'HEAD'])
  if (!head) return ''
  const branch = gitOut(root, ['rev-parse', '--abbrev-ref', 'HEAD'])
  if (!branch || branch === 'HEAD' || branch === 'main' || branch === 'master') return head
  const base = gitOut(root, ['merge-base', 'HEAD', 'origin/main'])
  return base ? base.slice(0, 12) : head
}

export function buildReport(snapshot) {
  const t = snapshot.totals || {}
  const lines = [
    '# Инвентаризация Stratum',
    '',
    `Снимок: ${snapshot.generatedAt || '—'} · коммит ${snapshot.commit || '—'}`,
    `Файлов: ${t.files ?? 0} · байт: ${t.bytes ?? 0} · модулей/PL: ${t.modules ?? 0} (с кодом ${t.codeModules ?? 0}) · страниц портала: ${t.pages ?? 0} · сущностей реестра: ${t.entities ?? 0}`,
    `Хеш проекта: ${t.hash || '—'}`,
    '',
    '## Файлы по типам',
    '',
    '| Тип | Файлов | Байт |',
    '|---|---|---|',
    ...Object.entries(t.byType || {}).sort().map(([type, count]) => `| ${type} | ${count} | ${(t.typeBytes || {})[type] || 0} |`),
    '',
    '## Модули',
    '',
    '| ID | Модуль | Версия | Файлов | Хеш | Статус |',
    '|---|---|---|---|---|---|',
    ...(snapshot.modules || []).map((m) => `| ${m.id || '—'} | ${m.name} | ${m.version || '—'} | ${m.files} | ${String(m.hash).slice(0, 12)} | ${String(m.status || '—').replace(/\|/g, '/').slice(0, 80)} |`),
    '',
    '## Честно',
    '',
    '- Уровень L0–L1: файлы, типы, модули/PL, версии, файловые и модульные sha256.',
    '- Функции/публичные контракты (L2) пока не перечисляются автоматически: это следующий слой; см. docs/inventory-engine.md.',
    '- Исключены служебные каталоги (`.git`, `.worktrees`, `node_modules`, `.cache`, `var`, `secrets`, сгенерированный html).',
    '',
  ]
  return lines.join('\n')
}

export function compareSnapshots(current, saved) {
  const errors = []
  if (!saved || typeof saved !== 'object') return ['снимок не читается']
  const a = current.totals || {}
  const b = saved.totals || {}
  if (a.files !== b.files) errors.push(`файлов: снимок ${b.files}, факт ${a.files}`)
  if (a.hash !== b.hash) errors.push('хеш проекта не совпадает со снимком')
  if (a.modules !== b.modules) errors.push(`модулей: снимок ${b.modules}, факт ${a.modules}`)
  const keyOf = (m) => m.id || m.path || m.name
  const am = new Map((current.modules || []).map((m) => [keyOf(m), m]))
  const bm = new Map((saved.modules || []).map((m) => [keyOf(m), m]))
  for (const m of saved.modules || []) {
    const key = keyOf(m)
    const cur = am.get(key)
    if (!cur) errors.push(`${key}: модуль из снимка исчез`)
    else if (cur.hash !== m.hash || cur.version !== m.version) errors.push(`${key}: версия/хеш изменились (${m.version} → ${cur.version})`)
  }
  for (const m of current.modules || []) if (!bm.has(keyOf(m))) errors.push(`${keyOf(m)}: новый модуль не в снимке`)
  return errors
}

export function checkSnapshot(root, file = join(root, SNAPSHOT)) {
  const current = scan(root)
  let saved = null
  try { saved = JSON.parse(readFileSync(file, 'utf8')) } catch { return ['снимок отсутствует или битый'] }
  const errors = compareSnapshots(current, saved)
  const commit = commitProblem(root, saved.commit)
  if (commit) errors.push(commit)
  return errors
}
/** Сверка commit снимка: он должен быть настоящим предком HEAD (или HEAD). */
export function commitProblem(root, savedCommit) {
  const commit = String(savedCommit || '').trim()
  if (!commit) return 'снимок без commit — сверка с HEAD невозможна'
  if (!/^[0-9a-f]{7,40}$/i.test(commit)) return `commit снимка не похож на git-хэш: ${commit}`
  try {
    execFileSync('git', ['-C', root, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' })
  } catch {
    return `commit снимка не найден в репозитории: ${commit}`
  }
  try {
    execFileSync('git', ['-C', root, 'merge-base', '--is-ancestor', commit, 'HEAD'], { stdio: 'ignore' })
  } catch {
    return `снимок снят не с предка HEAD: ${commit}`
  }
  return ''
}

function argValue(argv, name) {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

function main(argv = process.argv.slice(2)) {
  const root = argValue(argv, '--root') || ROOT
  const out = argValue(argv, '--out') || join(root, SNAPSHOT)
  const report = argValue(argv, '--report') || join(root, REPORT)
  if (argv.includes('--check')) {
    const errors = checkSnapshot(root, out)
    if (errors.length) {
      for (const error of errors) console.error(' - ' + error)
      process.exit(1)
    }
    console.log(`инвентарь актуален: ${out}`)
    return 0
  }
  const snap = scan(root)
  if (argv.includes('--write')) {
    if (existsSync(out)) {
      try {
        const saved = JSON.parse(readFileSync(out, 'utf8'))
        if (!compareSnapshots(snap, saved).length && !commitProblem(root, saved.commit)) {
          console.log(`инвентарь уже актуален: ${out}`)
          return 0
        }
      } catch { /* битый снимок — перепишем */ }
    }
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, JSON.stringify(snap, null, 2) + '\n')
    mkdirSync(dirname(report), { recursive: true })
    writeFileSync(report, buildReport(snap))
    console.log(`инвентарь: файлов ${snap.totals.files}, модулей ${snap.totals.modules}, сущностей ${snap.totals.entities} → ${out}`)
    return 0
  }
  console.log(JSON.stringify({ generatedAt: snap.generatedAt, commit: snap.commit, totals: snap.totals }, null, 2))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exit(main()) } catch (error) { console.error('ошибка: ' + error.message); process.exit(1) }
}
