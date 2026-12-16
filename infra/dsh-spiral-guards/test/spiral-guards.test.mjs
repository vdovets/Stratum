import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guardFacts, apply } from '../index.js'

function fakeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-guards-'))
  mkdirSync(join(root, 'scripts'), { recursive: true })
  writeFileSync(join(root, 'scripts', 'guard-facts.mjs'), "console.log(JSON.stringify({cardPath:'docs/sessions/x.md',cardErrors:[],planPortal:true}))\n")
  return root
}

test('guardFacts: читает JSON скрипта и отдаёт факты', () => {
  const root = fakeRoot()
  const res = guardFacts({ root })
  assert.equal(res.ok, true)
  assert.equal(res.facts.cardPath, 'docs/sessions/x.md')
})

test('apply: маршрут /facts и валидация card/session', async () => {
  const root = fakeRoot()
  let route
  const ctx = { connection: { fetch: { register: (r) => { route = r; return () => {} } } }, effect: (fn) => fn(), logger: null }
  apply(ctx, { root })
  const ok = await route.fetch(new Request('http://localhost/api/stratum-spiral-guards/facts?card=docs/sessions/x.md'))
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).version, '0.1.0')
  const bad = await route.fetch(new Request('http://localhost/api/stratum-spiral-guards/facts?card=../secret'))
  assert.equal(bad.status, 400)
  const badSession = await route.fetch(new Request('http://localhost/api/stratum-spiral-guards/facts?session=../x'))
  assert.equal(badSession.status, 400)
})
