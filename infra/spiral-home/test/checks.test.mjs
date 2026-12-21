import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gateState, gateRun, dietState, guardsFacts, noAiState, noAiCheck } from '../checks.mjs'
import { apply } from '../index.js'

function root() {
  return mkdtempSync(join(tmpdir(), 'spiral-checks-'))
}

test('gateState: последний результат из var/one-gate-last.json', () => {
  const dir = root()
  mkdirSync(join(dir, 'var'), { recursive: true })
  writeFileSync(join(dir, 'var', 'one-gate-last.json'), JSON.stringify({ ok: true, result: { total: 3, passed: 3 } }))
  const r = gateState(dir)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.equal(r.body.last.result.passed, 3)
  assert.equal(gateState(root()).body.last, null)
})

test('gateRun: runner впрыскивается, результат сохраняется', async () => {
  const dir = root()
  let calls = 0
  const r = await gateRun({
    root: dir,
    only: ['a'],
    runner: async (opts) => { calls += 1; assert.deepEqual(opts.only, ['a']); return { total: 1, passed: 1 } },
  })
  assert.equal(r.status, 200)
  assert.equal(calls, 1)
  assert.equal(r.body.result.passed, 1)
  const saved = JSON.parse(readFileSync(join(dir, 'var', 'one-gate-last.json'), 'utf8'))
  assert.equal(saved.result.passed, 1)
})

test('gateRun: ошибка runner — 500 с понятным сообщением', async () => {
  const r = await gateRun({ root: root(), runner: async () => { throw new Error('поломка') } })
  assert.equal(r.status, 500)
  assert.equal(r.body.ok, false)
  assert.equal(r.body.error, 'gate-failed')
  assert.match(r.body.message, /поломка/)
})

test('dietState: анализ и отчёт по AGENTS.md; без файла — 404', () => {
  const dir = root()
  writeFileSync(join(dir, 'AGENTS.md'), '## Раздел\nтекст раздела\n')
  const r = dietState(dir)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.equal(r.body.analysis.sections, 1)
  assert.match(r.body.report, /Диета AGENTS\.md/)
  const missing = dietState(root())
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error, 'no-agents')
})

test('guardsFacts: валидация card/session и впрыснутый запуск', () => {
  const dir = root()
  assert.equal(guardsFacts({ root: dir, card: '../secret.md' }).status, 400)
  assert.equal(guardsFacts({ root: dir, session: 'bad session!' }).status, 400)
  const ok = guardsFacts({
    root: dir,
    card: 'docs/sessions/2026-12-21-x.md',
    session: 'abc-123',
    run: (args) => {
      assert.equal(args[1], '--json')
      assert.ok(args.includes('--card'))
      assert.ok(args.includes('docs/sessions/2026-12-21-x.md'))
      assert.ok(args.includes('--session'))
      assert.ok(args.includes('abc-123'))
      return JSON.stringify({ cardPath: 'docs/sessions/2026-12-21-x.md', portal: { ok: true } })
    },
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.ok, true)
  assert.equal(ok.body.facts.cardPath, 'docs/sessions/2026-12-21-x.md')
})

test('guardsFacts: падение скрипта отдаёт ok:false со stdout-фактами, не 500', () => {
  const err = new Error('boom')
  err.status = 2
  err.stdout = JSON.stringify({ cardPath: 'partial' })
  const r = guardsFacts({ root: root(), run: () => { throw err } })
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, false)
  assert.equal(r.body.code, 2)
  assert.equal(r.body.facts.cardPath, 'partial')
})

test('noAiState: последнее окно из var/no-ai/last.json', () => {
  const dir = root()
  mkdirSync(join(dir, 'var', 'no-ai'), { recursive: true })
  writeFileSync(join(dir, 'var', 'no-ai', 'last.json'), JSON.stringify({ request: 'Проверь ссылки', window: { verdict: 'без ИИ' } }))
  const r = noAiState(dir)
  assert.equal(r.status, 200)
  assert.equal(r.body.window.verdict, 'без ИИ')
  assert.equal(r.body.request, 'Проверь ссылки')
  assert.equal(noAiState(root()).body.window, null)
})

test('noAiCheck: окно по просьбе сохраняется; пусто — 400', () => {
  const dir = root()
  const r = noAiCheck({ root: dir, text: 'Проверь ссылки и собери отчёт' })
  assert.equal(r.status, 200)
  assert.equal(r.body.window.verdict, 'без ИИ')
  assert.match(r.body.text, /КРАСНОЕ ОКНО/)
  const saved = JSON.parse(readFileSync(join(dir, 'var', 'no-ai', 'last.json'), 'utf8'))
  assert.equal(saved.window.verdict, 'без ИИ')
  const empty = noAiCheck({ root: dir, text: '  ' })
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error, 'empty')
})

test('маршруты apply: gate/diet/guards/noai зарегистрированы и отвечают', async () => {
  const dir = root()
  const routes = []
  const ctx = {
    connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } },
    effect: (fn) => fn(),
    logger: {},
  }
  apply(ctx, { root: dir })
  const paths = routes.map((r) => `${r.methods.join(',')} ${r.path}`)
  for (const p of ['GET /api/stratum-spiral-home/gate/state', 'POST /api/stratum-spiral-home/gate/run', 'GET /api/stratum-spiral-home/diet/state', 'GET /api/stratum-spiral-home/guards/facts', 'GET /api/stratum-spiral-home/noai/state', 'POST /api/stratum-spiral-home/noai/check']) {
    assert.ok(paths.includes(p), p)
  }
  const gate = await (await routes.find((r) => r.path.endsWith('/gate/state')).fetch(new Request('http://x/api/stratum-spiral-home/gate/state'))).json()
  assert.equal(gate.ok, true)
  assert.equal(gate.last, null)
  const diet = await (await routes.find((r) => r.path.endsWith('/diet/state')).fetch(new Request('http://x/api/stratum-spiral-home/diet/state'))).json()
  assert.equal(diet.ok, false)
  assert.equal(diet.error, 'no-agents')
  const guards = await (await routes.find((r) => r.path.endsWith('/guards/facts')).fetch(new Request('http://x/api/stratum-spiral-home/guards/facts?card=../bad.md'))).json()
  assert.equal(guards.error, 'bad-card')
  const noai = await (await routes.find((r) => r.path.endsWith('/noai/state')).fetch(new Request('http://x/api/stratum-spiral-home/noai/state'))).json()
  assert.equal(noai.ok, true)
  const check = await (await routes.find((r) => r.path.endsWith('/noai/check')).fetch(new Request('http://x/api/stratum-spiral-home/noai/check', { method: 'POST', body: '{}' }))).json()
  assert.equal(check.error, 'empty')
})
