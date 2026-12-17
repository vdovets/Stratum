#!/usr/bin/env node
/**
 * @file scripts/compose-drift.mjs
 * @role Drift-контроль compose: сверяет infra/<name>/docker-compose.yml с live-стеком Portainer.
 * @exports normalizeCompose, compareCompose, mapStackStatus, collectDrift
 * @invariants Не печатает и не сохраняет содержимое compose (там бывают literal-секреты):
 *             только статусы, счётчики строк и номера первого расхождения.
 * Использование:
 *   node scripts/compose-drift.mjs --check [--json] [--strict] [--stack <name>]
 *        [--stacks-dir infra] [--out <file>]
 * Коды возврата: 0 — структурного дрейфа нет; 1 — есть drift (или любой дифф с --strict);
 *                2 — ошибка чтения/API/токена.
 */
import fs from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function normalizeCompose(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .filter((line) => {
      const s = line.trim()
      return s && !s.startsWith('#')
    })
}

export function compareCompose(repoText, liveText) {
  const repo = normalizeCompose(repoText)
  const live = normalizeCompose(liveText)
  const rawRepo = String(repoText || '').replace(/\r/g, '')
  const rawLive = String(liveText || '').replace(/\r/g, '')
  const sameNorm = repo.join('\n') === live.join('\n')
  const status = rawRepo === rawLive ? 'same' : sameNorm ? 'comments-only' : 'drift'
  let firstDiffLine = -1
  if (status === 'drift') {
    const n = Math.max(repo.length, live.length)
    for (let i = 0; i < n; i += 1) {
      if (repo[i] !== live[i]) { firstDiffLine = i + 1; break }
    }
  }
  return { status, repoLines: repo.length, liveLines: live.length, firstDiffLine }
}

export function mapStackStatus({ repoExists, liveExists }) {
  if (!repoExists) return 'no-repo'
  if (!liveExists) return 'no-live'
  return 'compare'
}

function composeDirs(stacksDir) {
  const out = {}
  let entries = []
  try { entries = fs.readdirSync(stacksDir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    if (!e.isDirectory()) continue
    const file = join(stacksDir, e.name, 'docker-compose.yml')
    if (fs.existsSync(file)) out[e.name] = file
  }
  return out
}

async function api(base, token, path, timeoutMs = 30000) {
  const res = await fetch(base.replace(/\/$/, '') + path, {
    headers: { 'X-API-Key': token, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Portainer ${path} -> ${res.status}`)
  try { return JSON.parse(text) } catch { return text }
}

export async function collectDrift({
  stacksDir = 'infra',
  base = process.env.PORTAINER_URL || 'https://infra.offlinenet.io',
  endpoint = String(process.env.PORTAINER_ENDPOINT || '3'),
  token = '',
  stackName = '',
} = {}) {
  const repos = composeDirs(stacksDir)
  const all = await api(base, token, '/api/stacks')
  const stacks = (Array.isArray(all) ? all : [])
    .filter((s) => Number(s.EndpointId) === Number(endpoint))
    .filter((s) => !stackName || s.Name === stackName)
  const rows = []
  const seen = new Set()
  for (const s of stacks) {
    seen.add(s.Name)
    const repoFile = repos[s.Name]
    if (!repoFile) { rows.push({ name: s.Name, status: 'no-repo', repoLines: 0, liveLines: 0, firstDiffLine: -1 }); continue }
    const file = await api(base, token, `/api/stacks/${s.Id}/file`)
    const live = typeof file === 'string' ? file : (file?.StackFileContent || '')
    const cmp = compareCompose(fs.readFileSync(repoFile, 'utf8'), live)
    rows.push({ name: s.Name, ...cmp })
  }
  if (!stackName) {
    for (const name of Object.keys(repos)) {
      if (!seen.has(name)) rows.push({ name, status: 'no-live', repoLines: normalizeCompose(fs.readFileSync(repos[name], 'utf8')).length, liveLines: 0, firstDiffLine: -1 })
    }
  }
  rows.sort((a, b) => a.name.localeCompare(b.name))
  const counts = {
    stacks: rows.length,
    same: rows.filter((r) => r.status === 'same').length,
    commentsOnly: rows.filter((r) => r.status === 'comments-only').length,
    drift: rows.filter((r) => r.status === 'drift').length,
    noRepo: rows.filter((r) => r.status === 'no-repo').length,
    noLive: rows.filter((r) => r.status === 'no-live').length,
  }
  return { generatedAt: new Date().toISOString(), endpoint: String(endpoint), counts, stacks: rows }
}

function parseArgs(argv) {
  const out = { check: false, json: false, strict: false, stack: '', stacksDir: 'infra', out: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--check') out.check = true
    else if (a === '--json') out.json = true
    else if (a === '--strict') out.strict = true
    else if (a === '--stack') out.stack = argv[++i] || ''
    else if (a === '--stacks-dir') out.stacksDir = argv[++i] || out.stacksDir
    else if (a === '--out') out.out = argv[++i] || ''
  }
  return out
}

function renderText(report) {
  const c = report.counts
  const lines = [
    `compose drift: stacks=${c.stacks} same=${c.same} comments-only=${c.commentsOnly} drift=${c.drift} no-repo=${c.noRepo} no-live=${c.noLive}`,
  ]
  for (const s of report.stacks) {
    if (s.status === 'same' || s.status === 'comments-only') continue
    if (s.status === 'drift') lines.push(`DRIFT ${s.name} (repo ${s.repoLines} строк, live ${s.liveLines}, первое различие на строке ${s.firstDiffLine})`)
    else if (s.status === 'no-repo') lines.push(`NO-REPO ${s.name} — live-стек без файла в репозитории`)
    else if (s.status === 'no-live') lines.push(`NO-LIVE ${s.name} — файл в репозитории без live-стека`)
  }
  return lines.join('\n')
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  let token = ''
  try { token = fs.readFileSync(tokenFile, 'utf8').trim() } catch { token = '' }
  if (!token) { console.error('compose-drift: нет токена Portainer (' + tokenFile + ')'); return 2 }
  try {
    const report = await collectDrift({
      stacksDir: resolve(args.stacksDir),
      base: process.env.PORTAINER_URL || 'https://infra.offlinenet.io',
      endpoint: String(process.env.PORTAINER_ENDPOINT || '3'),
      token,
      stackName: args.stack,
    })
    if (args.out) {
      fs.mkdirSync(dirname(resolve(args.out)), { recursive: true })
      fs.writeFileSync(resolve(args.out), JSON.stringify(report, null, 2) + '\n')
    }
    if (args.json) console.log(JSON.stringify(report, null, 2))
    else console.log(renderText(report))
    if (!args.check) return 0
    const bad = args.strict
      ? report.counts.drift + report.counts.noRepo + report.counts.noLive > 0
      : report.counts.drift > 0
    return bad ? 1 : 0
  } catch (e) {
    console.error('compose-drift: ' + String(e.message || e))
    return 2
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main())
}
