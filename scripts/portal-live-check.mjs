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
export const BASE = 'https://core.offlinenet.io'
export const PAGES = ['/spiral.html', '/guide.html', '/analytics.html']
const TIMEOUT_MS = 10_000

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

async function main(argv) {
  const args = argv.slice(2)
  const baseAt = args.indexOf('--base')
  const base = baseAt > -1 ? args[baseAt + 1] : BASE
  const json = args.includes('--json')
  const pages = args.filter((a) => a.startsWith('/'))
  const report = await checkPortal({ base, pages: pages.length ? pages : PAGES })
  if (json) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    for (const r of report.results) console.log(`${r.ok ? '✓' : '✗'} ${r.url} — ${r.status} (${r.ms} мс) ${r.note}`)
  }
  return report.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === 'file://' + process.argv[1]) {
  process.exitCode = await main(process.argv)
}
