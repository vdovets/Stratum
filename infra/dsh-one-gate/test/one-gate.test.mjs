import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGate, formatGate } from '../gate.mjs'
import { apply } from '../index.js'

test('runGate: runs checks in one call and returns concise summary', async () => {
  const root = mkdtempSync(join(tmpdir(), 'one-gate-'))
  mkdirSync(join(root, 'scripts'))
  writeFileSync(join(root, 'scripts', 'ok.mjs'), "console.log('чисто')")
  const checks = [
    { id: 'ok', command: process.execPath, args: ['scripts/ok.mjs'] },
    { id: 'fail', command: process.execPath, args: ['-e', "console.error('поломка'); process.exit(2)"] },
  ]
  const r = await runGate({ root, checks, timeoutMs: 5000 })
  assert.equal(r.total, 2)
  assert.equal(r.passed, 1)
  assert.equal(r.failed, 1)
  assert.equal(r.ok, false)
  assert.match(r.results.find((x) => x.id === 'fail').output, /поломка/)
  assert.match(formatGate(r), /гейт: 1\/2 ok/)
  assert.equal(r.results.find((x) => x.id === 'ok').output, undefined)
})

test('runGate: timeout does not hang the gate', async () => {
  const r = await runGate({ root: mkdtempSync(join(tmpdir(), 'one-gate-')), checks: [{ id: 'slow', command: process.execPath, args: ['-e', 'setTimeout(()=>{}, 10000)'] }], timeoutMs: 150 })
  assert.equal(r.ok, false)
  assert.equal(r.results[0].timedOut, true)
  assert.match(r.results[0].summary, /таймаут/)
})

test('runGate: unknown --only and empty selection are failures, not green', async () => {
  const root = mkdtempSync(join(tmpdir(), 'one-gate-'))
  const checks = [{ id: 'ok', command: process.execPath, args: ['-e', 'console.log(1)'] }]
  const a = await runGate({ root, checks, only: ['nope'], timeoutMs: 2000 })
  assert.equal(a.ok, false)
  assert.match(a.results[0].summary, /неизвестные проверки/)
  const b = await runGate({ root, checks: [], timeoutMs: 2000 })
  assert.equal(b.ok, false)
  assert.match(b.results[0].summary, /нет выбранных/)
})

test('runGate: timeout kills descendant group and returns promptly', async () => {
  const root = mkdtempSync(join(tmpdir(), 'one-gate-'))
  const code = "const {spawn}=require('child_process');spawn(process.execPath,['-e','setTimeout(()=>{},3000)'],{stdio:'inherit'});setTimeout(()=>{},3000)"
  const start = Date.now()
  const r = await runGate({ root, checks: [{ id: 'tree', command: process.execPath, args: ['-e', code] }], timeoutMs: 200 })
  assert.equal(r.ok, false)
  assert.equal(r.results[0].timedOut, true)
  assert.ok(Date.now() - start < 1500, 'гейт не должен ждать внуков')
})

test('routes: state and run use injected runner and save last', async () => {
  const root = mkdtempSync(join(tmpdir(), 'one-gate-'))
  const routes = []
  const ctx = {
    connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } },
    effect: (fn) => fn(),
  }
  let calls = 0
  apply(ctx, { root, runner: async (opts) => { calls += 1; return { ok: true, version: '0.1.0', total: 1, passed: 1, failed: 0, wallMs: 1, results: [{ id: 'x', ok: true, ms: 1, summary: 'ok' }], root: opts.root } } })
  const run = routes.find((r) => r.path.endsWith('/run'))
  const state = routes.find((r) => r.path.endsWith('/state'))
  const res = await run.fetch(new Request('http://x/api/stratum-one-gate/run', { method: 'POST', body: '{}' }))
  const j = await res.json()
  assert.equal(j.ok, true)
  assert.equal(j.result.passed, 1)
  assert.equal(calls, 1)
  const s = await (await state.fetch(new Request('http://x/api/stratum-one-gate/state'))).json()
  assert.equal(s.last.result.passed, 1)
})
