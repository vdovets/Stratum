#!/usr/bin/env node
// portal-live-check — живая страница портала отвечает, а не «ну вроде да».
//
// Зачем: деплой печатает «портал обновлён», но версию и дату снимка проверяли
// глазами. Здесь — машинная проверка: страница отвечает 200 (без Access List)
// или 401 (под Access List — норма), не 5xx и не таймаут.
//
//   node scripts/portal-live-check.mjs                 # три страницы по умолчанию
//   node scripts/portal-live-check.mjs --base https://core.offlinenet.io /spiral.html
//   node scripts/portal-live-check.mjs --json
//   node scripts/portal-live-check.mjs --internal      # дополнительно проверить страницы контейнера portal в обход Access List (ловит 5xx за авторизацией)
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

export const BASE = 'https://core.offlinenet.io'
export const PAGES = ['/spiral.html', '/guide.html', '/analytics.html', '/portal-loop.html', '/vscode.html']
const TIMEOUT_MS = 10_000
const SSH_HOST = process.env.PORTAL_SSH_HOST || 'agent@82.23.177.216'
const SSH_PORT = process.env.PORTAL_SSH_PORT || '2222'
const SSH_KNOWN = process.env.PORTAL_SSH_KNOWN_HOSTS || '/workspace/ops/ssh/known_hosts'
const SSH_KEY_CANDIDATES = [
  process.env.PORTAL_SSH_KEY,
  '/workspace/ops/ssh/id_ed25519_stratum',
  '/run/secrets/ssh/id_ed25519_stratum',
].filter(Boolean)

/** Проверить одну страницу. `fetchImpl` подменяется в тестах. */
export async function checkPage(url, fetchImpl = fetch, timeoutMs = TIMEOUT_MS) {
  const started = Date.now()
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    })
    const ms = Date.now() - started
    const ok = res.status === 200 || res.status === 401
    return {
      url,
      status: res.status,
      ok,
      ms,
      note: res.status === 401 ? 'под Access List (401) — норма' : ok ? 'ok' : 'не 200/401',
    }
  } catch (error) {
    return { url, status: 0, ok: false, ms: Date.now() - started, note: error.message }
  }
}

export async function checkPortal({ base = BASE, pages = PAGES, fetchImpl = fetch } = {}) {
  const results = []
  for (const page of pages) results.push(await checkPage(base.replace(/\/$/, '') + page, fetchImpl))
  return { ok: results.every((r) => r.ok), results }
}

function shQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

export function defaultInternalRun(command) {
  const key = SSH_KEY_CANDIDATES.find((p) => existsSync(p))
  if (!key) return { status: 1, out: 'нет SSH-ключа для внутренней проверки портала' }
  const res = spawnSync('ssh', [
    '-i', key, '-p', SSH_PORT, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10',
    ...(existsSync(SSH_KNOWN) ? ['-o', 'UserKnownHostsFile=' + SSH_KNOWN] : []),
    SSH_HOST, command,
  ], { encoding: 'utf8', timeout: 60000 })
  return { status: res.status ?? 1, out: (res.stdout || '') + (res.stderr || '') }
}

/** Внутренняя проверка: страницы контейнера portal напрямую, в обход Access List (ловит 5xx за авторизацией). */
export function checkInternalPages({ pages = PAGES, run = defaultInternalRun, container = 'portal' } = {}) {
  const list = pages.map(shQuote).join(' ')
  const cmd = `ip=$(sudo -n docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' ${shQuote(container)} | awk '{print $1}'); [ -n "$ip" ] || { echo "portal: IP не найден"; exit 1; }; for p in ${list}; do code=$(curl -s -o /dev/null -m 8 -w '%{http_code}' "http://$ip$p"); echo "$p $code"; done`
  const res = run(cmd)
  const out = typeof res === 'string' ? res : (res && res.out) || ''
  const results = []
  for (const page of pages) {
    const line = out.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith(page + ' '))
    const status = line ? Number(line.slice(page.length + 1).trim()) || 0 : 0
    const ok = status === 200 || status === 401
    results.push({
      url: 'internal' + page,
      status,
      ok,
      ms: 0,
      note: line ? (ok ? 'внутренняя проверка (в обход Access List) — ok' : 'внутренняя проверка: не 200/401') : 'внутренняя проверка: нет ответа',
    })
  }
  const failedCommand = typeof res === 'object' && res && res.status && res.status !== 0 && !results.some((r) => r.status)
  return { ok: results.every((r) => r.ok), results, ...(failedCommand ? { error: out.trim().slice(0, 200) } : {}) }
}

async function main(argv) {
  const args = argv.slice(2)
  const baseAt = args.indexOf('--base')
  const base = baseAt > -1 ? args[baseAt + 1] : BASE
  const json = args.includes('--json')
  const internal = args.includes('--internal')
  const pages = args.filter((a) => a.startsWith('/'))
  const wanted = pages.length ? pages : PAGES
  const report = await checkPortal({ base, pages: wanted })
  const inner = internal ? checkInternalPages({ pages: wanted }) : null
  if (json) {
    console.log(JSON.stringify(inner ? { ...report, internal: inner, ok: report.ok && inner.ok } : report, null, 2))
  } else {
    for (const r of report.results) console.log(`${r.ok ? '✓' : '✗'} ${r.url} — ${r.status} (${r.ms} мс) ${r.note}`)
    if (inner) for (const r of inner.results) console.log(`${r.ok ? '✓' : '✗'} ${r.url} — ${r.status} ${r.note}`)
  }
  return report.ok && (!inner || inner.ok) ? 0 : 1
}

if (process.argv[1] && import.meta.url === 'file://' + process.argv[1]) {
  process.exitCode = await main(process.argv)
}
