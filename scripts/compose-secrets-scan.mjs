#!/usr/bin/env node
/**
 * @file scripts/compose-secrets-scan.mjs
 * @role Поиск literal-секретов в environment compose (repo и live Portainer) без печати значений.
 * @exports isSecretKey, literalSecretValue, urlCredentialLiteral, scanComposeText
 * @invariants Значения не выводятся и не сохраняются: только имя ключа, стек/файл и номер строки.
 * Использование:
 *   node scripts/compose-secrets-scan.mjs [--check] [--json] [--repo-only] [--stack <name>]
 *        [--stacks-dir infra] [--out <file>]
 * Коды возврата: 0 — literal-секретов нет (или без --check); 1 — найдены; 2 — ошибка.
 */
import fs from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'

const SECRET_KEY_RE = /(password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|credential|auth|(?:^|_)pass(?:$|_)|(?:^|_)key$)/i
const SAFE_SUFFIX_RE = /_(file|path|dir|name|user|username|enabled|ttl|expiry|timeout|url|limit)$/i

export function isSecretKey(key) {
  const k = String(key || '')
  if (!SECRET_KEY_RE.test(k)) return false
  if (SAFE_SUFFIX_RE.test(k)) return false
  return true
}

/** true, если значение выглядит как литерал, а не ссылка на переменную/файл/пустое. */
export function literalSecretValue(raw) {
  let v = String(raw ?? '').trim()
  if (!v) return false
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim()
  if (!v) return false
  if (/^\$(?:\{[A-Za-z_][A-Za-z0-9_]*(?:[:!?+][^}]*)?\}|[A-Za-z_][A-Za-z0-9_]*)$/.test(v)) return false
  if (v.startsWith('/run/secrets/') || v.startsWith('secrets/')) return false
  if (/^(true|false|null|~)$/i.test(v)) return false
  return true
}

/** true, если в URL или в default-значении интерполяции есть литеральный пароль. */
function isVarRefToken(v) {
  return /^\$(?:\{[A-Za-z_][A-Za-z0-9_]*(?:[:!?+-][^}]*)?\}|[A-Za-z_][A-Za-z0-9_]*)$/.test(String(v || ''))
}

function hasPlainUrlCredential(v) {
  const masked = String(v || '').replace(/\$\{[^}]*\}/g, '$VAR')
  const m = /[a-z][a-z0-9+.-]*:\/\/([^@\s/]*)@/i.exec(masked)
  if (!m) return false
  const cred = m[1]
  const c = cred.indexOf(':')
  if (c < 0) return false
  const pass = cred.slice(c + 1)
  if (!pass || isVarRefToken(pass)) return false
  return true
}

export function urlCredentialLiteral(raw) {
  let v = String(raw ?? '').trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim()
  if (!v) return false
  if (hasPlainUrlCredential(v)) return true
  for (const m of v.matchAll(/\$\{[A-Za-z_][A-Za-z0-9_]*:[-?]([^}]*)\}/g)) {
    const def = m[1]
    if (!def) continue
    if (hasPlainUrlCredential(def)) return true
    if (def.includes('@') && /^[^:@\s/]+:[^@\s]+@/.test(def)) return true
  }
  return false
}

export function scanComposeText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const hits = []
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    let key = ''
    let raw = ''
    const listMatch = /^-\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*=\s*(.*)$/.exec(trimmed)
    const mapMatch = /^["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*:\s*(.*)$/.exec(trimmed)
    if (listMatch) { key = listMatch[1]; raw = listMatch[2] }
    else if (mapMatch) { key = mapMatch[1]; raw = mapMatch[2] }
    else continue
    if (isSecretKey(key)) {
      if (!literalSecretValue(raw)) continue
    } else if (/(?:^|_)URL$/i.test(key)) {
      if (!urlCredentialLiteral(raw)) continue
    } else {
      continue
    }
    hits.push({ key, line: i + 1 })
  }
  return hits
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

export async function collectSecretHits({
  stacksDir = 'infra',
  base = process.env.PORTAINER_URL || 'https://infra.offlinenet.io',
  endpoint = String(process.env.PORTAINER_ENDPOINT || '3'),
  token = '',
  stackName = '',
  repoOnly = false,
} = {}) {
  const repos = composeDirs(stacksDir)
  const hits = []
  for (const [name, file] of Object.entries(repos)) {
    if (stackName && name !== stackName) continue
    const found = scanComposeText(fs.readFileSync(file, 'utf8'))
    for (const h of found) hits.push({ scope: 'repo', stack: name, ...h })
  }
  if (!repoOnly) {
    const all = await api(base, token, '/api/stacks')
    const stacks = (Array.isArray(all) ? all : [])
      .filter((s) => Number(s.EndpointId) === Number(endpoint))
      .filter((s) => !stackName || s.Name === stackName)
    for (const s of stacks) {
      const file = await api(base, token, `/api/stacks/${s.Id}/file`)
      const live = typeof file === 'string' ? file : (file?.StackFileContent || '')
      const found = scanComposeText(live)
      for (const h of found) hits.push({ scope: 'live', stack: s.Name, ...h })
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    endpoint: String(endpoint),
    counts: { hits: hits.length, repo: hits.filter((h) => h.scope === 'repo').length, live: hits.filter((h) => h.scope === 'live').length },
    hits,
  }
}

function parseArgs(argv) {
  const out = { check: false, json: false, repoOnly: false, stack: '', stacksDir: 'infra', out: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--check') out.check = true
    else if (a === '--json') out.json = true
    else if (a === '--repo-only') out.repoOnly = true
    else if (a === '--stack') out.stack = argv[++i] || ''
    else if (a === '--stacks-dir') out.stacksDir = argv[++i] || out.stacksDir
    else if (a === '--out') out.out = argv[++i] || ''
  }
  return out
}

function renderText(report) {
  const lines = [`compose secrets: hits=${report.counts.hits} repo=${report.counts.repo} live=${report.counts.live}`]
  for (const h of report.hits) lines.push(`${h.scope === 'repo' ? 'REPO' : 'LIVE'} ${h.stack}: ${h.key} (строка ${h.line})`)
  return lines.join('\n')
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  let token = ''
  if (!args.repoOnly) {
    try { token = fs.readFileSync(tokenFile, 'utf8').trim() } catch { token = '' }
    if (!token) { console.error('compose-secrets-scan: нет токена Portainer (' + tokenFile + ')'); return 2 }
  }
  try {
    const report = await collectSecretHits({
      stacksDir: resolve(args.stacksDir),
      base: process.env.PORTAINER_URL || 'https://infra.offlinenet.io',
      endpoint: String(process.env.PORTAINER_ENDPOINT || '3'),
      token,
      stackName: args.stack,
      repoOnly: args.repoOnly,
    })
    if (args.out) {
      fs.mkdirSync(dirname(resolve(args.out)), { recursive: true })
      fs.writeFileSync(resolve(args.out), JSON.stringify(report, null, 2) + '\n')
    }
    if (args.json) console.log(JSON.stringify(report, null, 2))
    else console.log(renderText(report))
    if (args.check && report.counts.hits > 0) return 1
    return 0
  } catch (e) {
    console.error('compose-secrets-scan: ' + String(e.message || e))
    return 2
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main())
}
