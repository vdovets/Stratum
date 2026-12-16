/**
 * One gate: run all local checks in one call, in parallel, with bounded output.
 * No network, no model, no writes. Reads the repo; each check is a command.
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const VERSION = '0.1.2'

function listTests(root) {
  const out = []
  const infra = join(root, 'infra')
  let entries = []
  try { entries = readdirSync(infra, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    if (!e.isDirectory() || !e.name.startsWith('dsh-')) continue
    const dir = join(infra, e.name, 'test')
    let files = []
    try { files = readdirSync(dir) } catch { continue }
    for (const f of files.sort()) if (f.endsWith('.test.mjs')) out.push(join('infra', e.name, 'test', f))
  }
  for (const f of ['one-gate.test.mjs', 'local-ai.test.mjs', 'token-tweaks-ab.test.mjs', 'local-ai-tasks.test.mjs']) if (existsSync(join(root, 'scripts', f))) out.push('scripts/' + f)
  return out
}

export function defaultChecks(root) {
  const tests = listTests(root)
  const list = []
  if (tests.length) list.push({ id: 'tests:plugins', command: process.execPath, args: ['--test', ...tests] })
  const add = (id, command, args) => {
    if (args.some((a) => a.endsWith('.mjs') || a.endsWith('.sh')) && !existsSync(join(root, args.find((a) => a.endsWith('.mjs') || a.endsWith('.sh'))))) return
    list.push({ id, command, args })
  }
  add('secrets', 'bash', ['scripts/check-secrets.sh'])
  add('links', process.execPath, ['scripts/links-check.mjs'])
  add('catalog', process.execPath, ['scripts/catalog-check.mjs', '--quiet'])
  add('registry', process.execPath, ['scripts/entity-registry-check.mjs', '--check'])
  add('budget', process.execPath, ['scripts/context-budget.mjs', '--check'])
  add('inventory', process.execPath, ['scripts/inventory.mjs', '--check'])
  add('knowledge-map', process.execPath, ['scripts/knowledge-map.mjs', '--check'])
  add('sessions', process.execPath, ['scripts/sessions-index.mjs', '--check'])
  add('portal-sync', process.execPath, ['scripts/portal-sync.mjs', '--check'])
  add('agents', process.execPath, ['scripts/agents-rule-guard.mjs', '--base', 'origin/main'])
  add('agents-diet', process.execPath, ['scripts/agents-diet.mjs', '--dry', '--json'])
  add('tools-map', process.execPath, ['scripts/tools-map.mjs', '--check'])
  add('rules-map', process.execPath, ['scripts/rules-map.mjs', '--check'])
  return list
}

function runOne(root, check, timeoutMs, env) {
  const started = Date.now()
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(check.command, check.args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
    } catch (e) {
      resolve({ id: check.id, ok: false, code: null, ms: 0, timedOut: false, output: String(e.message || e), summary: 'не запустилось' })
      return
    }
    let out = ''
    let err = ''
    const append = (which, buf) => {
      const text = buf.toString('utf8')
      if (which === 'out') out = (out + text).slice(-30000)
      else err = (err + text).slice(-20000)
    }
    child.stdout?.on('data', (b) => append('out', b))
    child.stderr?.on('data', (b) => append('err', b))
    let timedOut = false
    let settled = false
    let killTimer
    const finish = (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer); clearTimeout(killTimer)
      const combined = (out + '\n' + err).trim()
      let summary = ''
      const pass = /ℹ\s+pass\s+(\d+)/.exec(combined)
      const fail = /ℹ\s+fail\s+(\d+)/.exec(combined)
      if (pass && fail) summary = `тесты: ${pass[1]} pass, ${fail[1]} fail`
      else {
        const lines = combined.split('\n').map((l) => l.trim()).filter(Boolean)
        summary = (lines[lines.length - 1] || '').slice(0, 180)
      }
      resolve({ id: check.id, ok: code === 0 && !timedOut, code: timedOut ? null : code, ms: Date.now() - started, timedOut, output: combined, summary: timedOut ? `таймаут ${timeoutMs} мс` : summary })
    }
    const timer = setTimeout(() => {
      timedOut = true
      try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL') } catch {}
      killTimer = setTimeout(() => finish(null), 300)
    }, timeoutMs)
    child.on('error', (e) => { if (!settled) { clearTimeout(timer); clearTimeout(killTimer); settled = true; resolve({ id: check.id, ok: false, code: null, ms: Date.now() - started, timedOut, output: String(e.message || e), summary: 'ошибка запуска' }) } })
    child.on('close', (code) => finish(code))
  })
}

export async function runGate(options = {}) {
  const root = String(options.root || process.cwd())
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 180000
  const concurrency = Math.max(1, Math.min(8, Number(options.concurrency) || 4))
  const only = Array.isArray(options.only) ? new Set(options.only.map(String)) : null
  const skip = new Set(Array.isArray(options.skip) ? options.skip.map(String) : [])
  const base = Array.isArray(options.checks) ? options.checks : defaultChecks(root)
  const selected = base.filter((c) => (!only || only.has(c.id)) && !skip.has(c.id))
  const known = new Set(base.map((c) => c.id))
  const unknown = only ? [...only].filter((id) => !known.has(id)) : []
  const startedAt = Date.now()
  if (unknown.length || selected.length === 0) {
    const reason = unknown.length ? `неизвестные проверки: ${unknown.join(', ')}` : 'нет выбранных проверок'
    return { ok: false, version: VERSION, total: 0, passed: 0, failed: 1, wallMs: Date.now() - startedAt, totalMs: 0, results: [{ id: 'gate', ok: false, code: 1, ms: 0, timedOut: false, summary: reason, output: reason }], at: new Date().toISOString() }
  }
  const results = []
  let index = 0
  async function worker() {
    while (index < selected.length) {
      const check = selected[index++]
      results.push(await runOne(root, check, timeoutMs, options.env || {}))
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, selected.length || 1) }, () => worker()))
  results.sort((a, b) => base.findIndex((c) => c.id === a.id) - base.findIndex((c) => c.id === b.id))
  const failed = results.filter((r) => !r.ok)
  const totalMs = results.reduce((n, r) => n + r.ms, 0)
  return {
    ok: failed.length === 0,
    version: VERSION,
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    wallMs: Date.now() - startedAt,
    totalMs,
    results: results.map((r) => ({ id: r.id, ok: r.ok, code: r.code, ms: r.ms, timedOut: r.timedOut, summary: r.summary, output: r.ok ? undefined : r.output.slice(-4000) })),
    at: new Date().toISOString(),
  }
}

export function formatGate(result) {
  const lines = [`гейт: ${result.passed}/${result.total} ok · ${result.wallMs} мс · без модели`]
  for (const r of result.results.filter((x) => !x.ok)) {
    lines.push(`✗ ${r.id}: ${r.summary}`)
    if (r.output) lines.push(...r.output.split('\n').slice(-10).map((l) => '  ' + l))
  }
  if (result.ok) lines.push('всё зелёное — один вызов, один ответ')
  return lines.join('\n')
}
