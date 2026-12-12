#!/usr/bin/env node
/**
 * @file scripts/plugin-verify.mjs
 * @role Проверка имён плагинов DSH до аудита: существует ли пакет, кто автор, сколько качают.
 * @usage node scripts/plugin-verify.mjs <имя…> [--json] [--catalog] [--token <gh>]
 * @invariants Только чтение реестра npm, npm-статистики, GitHub API и индекса каталога;
 *             ничего не скачивает и не устанавливает, секретов не читает.
 * @exports parseArgs, parseSpec, registryUrl, downloadUrl, summarize, verdictOf, formatTable
 */
const REGISTRY = 'https://registry.npmjs.org'
const DOWNLOADS = 'https://api.npmjs.org/downloads/point/last-week'
const CATALOG = 'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json'
const PLACEHOLDER = /name reserved|placeholder|temporary package|first release/i

export function parseArgs(argv) {
  const names = []
  const opts = { json: false, catalog: false, token: process.env.GITHUB_TOKEN ?? '' }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') opts.json = true
    else if (arg === '--catalog') opts.catalog = true
    else if (arg === '--token') opts.token = argv[++i] ?? ''
    else if (arg.startsWith('-')) throw new Error(`неизвестный флаг: ${arg}`)
    else names.push(arg)
  }
  return { names, opts }
}

export function parseSpec(spec) {
  const at = spec.lastIndexOf('@')
  if (spec.startsWith('@')) {
    const slash = spec.indexOf('/')
    if (slash < 0) throw new Error(`неверное имя пакета: ${spec}`)
    if (at > slash) return { name: spec.slice(0, at), version: spec.slice(at + 1) }
    return { name: spec, version: null }
  }
  if (at > 0) return { name: spec.slice(0, at), version: spec.slice(at + 1) }
  return { name: spec, version: null }
}

export const registryUrl = (name) => `${REGISTRY}/${encodeURIComponent(name)}`
export const downloadUrl = (name) => `${DOWNLOADS}/${encodeURIComponent(name)}`

export function verdictOf(row) {
  if (!row.exists) return 'MISSING'
  if (row.placeholder) return 'PLACEHOLDER'
  if (row.downloads !== null && row.downloads < 50) return 'TINY'
  return 'OK'
}

export function summarize({ name, meta, downloads, repo, catalogHit = null }) {
  if (!meta) {
    return {
      name, exists: false, version: null, published: null, downloads: null,
      stars: null, pushed: null, repository: null, description: null,
      placeholder: false, catalogHit, verdict: 'MISSING',
    }
  }
  const version = meta['dist-tags']?.latest ?? null
  const published = meta.time?.[version] ?? null
  const info = (version && meta.versions?.[version]) ?? {}
  const description = meta.description ?? info.description ?? null
  return {
    name,
    exists: true,
    version,
    published: published ? published.slice(0, 10) : null,
    downloads: downloads ?? null,
    stars: repo?.stargazers_count ?? null,
    pushed: repo?.pushed_at ? repo.pushed_at.slice(0, 10) : null,
    repository: repo?.html_url ?? info.repository?.url ?? null,
    description,
    placeholder: PLACEHOLDER.test(description ?? ''),
    catalogHit,
    verdict: verdictOf({ exists: true, placeholder: PLACEHOLDER.test(description ?? ''), downloads }),
  }
}

export function formatTable(rows) {
  const cols = [
    ['name', 'Пакет'],
    ['verdict', 'Вердикт'],
    ['version', 'Версия'],
    ['published', 'Опубл.'],
    ['downloads', 'Загр./нед'],
    ['stars', '★'],
    ['pushed', 'Пуш'],
  ]
  const cell = (row, key) => {
    const value = row[key]
    return value === null || value === undefined ? '—' : String(value)
  }
  const widths = cols.map(([key, title]) => Math.max(
    title.length,
    ...rows.map((row) => cell(row, key).length),
  ))
  const line = (values) => values.map((value, i) => value.padEnd(widths[i])).join('  ').trimEnd()
  const out = [line(cols.map(([, title]) => title))]
  for (const row of rows) out.push(line(cols.map(([key]) => cell(row, key))))
  return out.join('\n')
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers: { 'user-agent': 'stratum-plugin-verify', ...headers } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}

function githubRepo(url) {
  if (!url) return null
  const m = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#]|$)/.exec(url)
  return m ? `${m[1]}/${m[2]}` : null
}

async function lookup(name, opts, catalog) {
  const meta = await fetchJson(registryUrl(name))
  const downloads = meta
    ? (await fetchJson(downloadUrl(name)).catch(() => null))?.downloads ?? null
    : null
  let repo = null
  const repoUrl = meta?.versions?.[meta['dist-tags']?.latest]?.repository?.url
    ?? meta?.repository?.url
  const slug = githubRepo(repoUrl)
  if (slug) {
    try {
      repo = await fetchJson(`https://api.github.com/repos/${slug}`, opts.token
        ? { authorization: `Bearer ${opts.token}` }
        : {})
    } catch {
      repo = null
    }
  }
  const catalogHit = catalog ? catalog.has(name) : null
  return summarize({ name, meta, downloads, repo, catalogHit })
}

async function loadCatalogFromWeb() {
  const res = await fetch(CATALOG, { headers: { 'user-agent': 'stratum-plugin-verify' } })
  if (!res.ok) throw new Error(`каталог: HTTP ${res.status}`)
  const index = await res.json()
  const plugins = index.plugins ?? []
  return new Set(plugins.map((entry) => entry.name))
}

async function main() {
  const { names, opts } = parseArgs(process.argv.slice(2))
  if (names.length === 0) {
    console.error('использование: node scripts/plugin-verify.mjs <имя…> [--json] [--catalog] [--token <gh>]')
    process.exit(2)
  }
  const catalog = opts.catalog ? await loadCatalogFromWeb() : null
  const rows = []
  for (const spec of names) {
    const { name } = parseSpec(spec)
    rows.push(await lookup(name, opts, catalog))
  }
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2))
  } else {
    console.log(formatTable(rows))
    const missing = rows.filter((row) => row.verdict === 'MISSING')
    if (missing.length) {
      console.error(`\nне найдено в реестре: ${missing.map((row) => row.name).join(', ')}`)
      console.error('проверьте полное имя: короткое имя часто ведёт на пустышку или другой пакет')
    }
  }
  process.exit(rows.some((row) => row.verdict === 'MISSING') ? 1 : 0)
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((error) => {
    console.error(`ошибка: ${error.message}`)
    process.exit(2)
  })
}
