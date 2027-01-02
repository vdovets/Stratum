import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, name } from '../index.js'

const SID = 'session-a48c4326-8c4a-46fd-90dc-04e728b0bb75'
const TOKEN = 'Q'.repeat(24)

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), 'public-link-plugin-'))
  mkdirSync(join(root, 'scripts'), { recursive: true })
  writeFileSync(
    join(root, 'scripts', 'liveshare-public-snapshot.mjs'),
    `const args = process.argv.slice(2)
const get = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : '' }
const sessionId = get('--session')
if (sessionId === 'fail-session') { console.error('boom'); process.exit(1) }
const token = 'AAAA' + 'B'.repeat(20)
console.log(JSON.stringify({ sessionId, title: get('--title') || 'T', messages: 7, token, html: 'https://x.example/public/' + token, txt: 'https://x.example/public/' + token + '.txt', expires: '10.01.2027, 12:00:00', expiresAt: Date.now() + 3600000 }))
`,
  )
  return root
}

function fixtureCtx() {
  const routes = new Map()
  const ctx = {
    connection: { fetch: { register: (route) => { routes.set(route.path, route); return () => routes.delete(route.path) } } },
    effect: (fn) => fn(),
    logger: { info() {}, warn() {} },
  }
  return { ctx, routes }
}

test('manifest exports host plugin identity', () => {
  assert.equal(name, 'stratum-public-session-link')
  assert.deepEqual(inject, ['connection'])
})

test('routes are registered under /api/stratum-public-link', () => {
  const root = fixtureRoot()
  const { ctx, routes } = fixtureCtx()
  apply(ctx, { root, publicDir: join(root, 'public') })
  assert.deepEqual([...routes.keys()].sort(), [
    '/api/stratum-public-link/create',
    '/api/stratum-public-link/list',
    '/api/stratum-public-link/revoke',
  ])
  rmSync(root, { recursive: true, force: true })
})

test('create rejects bad session id and creates a link for a good one', async () => {
  const root = fixtureRoot()
  const publicDir = join(root, 'public')
  const { ctx, routes } = fixtureCtx()
  apply(ctx, { root, publicDir })
  const route = routes.get('/api/stratum-public-link/create')
  const bad = await route.fetch(new Request('http://local/api/stratum-public-link/create', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'bad id' }),
  }))
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'bad-session')

  const ok = await route.fetch(new Request('http://local/api/stratum-public-link/create', {
    method: 'POST',
    body: JSON.stringify({ sessionId: SID, ttlHours: 24, title: 'Hello' }),
  }))
  assert.equal(ok.status, 200)
  const body = await ok.json()
  assert.equal(body.ok, true)
  assert.equal(body.sessionId, SID)
  assert.match(body.token, /^AAAA/)
  assert.equal(body.link, 'https://x.example/public/' + body.token)
  assert.equal(body.txtLink, body.link + '.txt')
  assert.equal(body.messages, 7)
  assert.equal(body.ttlHours, 24)
  rmSync(root, { recursive: true, force: true })
})

test('create reports generator failure with 500', async () => {
  const root = fixtureRoot()
  const { ctx, routes } = fixtureCtx()
  apply(ctx, { root, publicDir: join(root, 'public') })
  const route = routes.get('/api/stratum-public-link/create')
  const res = await route.fetch(new Request('http://local/api/stratum-public-link/create', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'fail-session' }),
  }))
  assert.equal(res.status, 500)
  assert.equal((await res.json()).error, 'snapshot-failed')
  rmSync(root, { recursive: true, force: true })
})

test('list returns only tokens of the requested session and revoke deletes files', async () => {
  const root = fixtureRoot()
  const publicDir = join(root, 'public')
  mkdirSync(publicDir, { recursive: true })
  const now = Date.now()
  const a = { token: TOKEN, sessionId: SID, title: 'A', messages: 3, expiresAt: now + 3600000 }
  const b = { token: 'R'.repeat(24), sessionId: 'session-other-123', title: 'B', messages: 1, expiresAt: now + 3600000 }
  for (const m of [a, b]) {
    writeFileSync(join(publicDir, `${m.token}.json`), JSON.stringify(m))
    writeFileSync(join(publicDir, `${m.token}.html`), '<h1>x</h1>')
    writeFileSync(join(publicDir, `${m.token}.txt`), 'x')
  }
  const { ctx, routes } = fixtureCtx()
  apply(ctx, { root, publicDir })
  const listRes = await routes.get('/api/stratum-public-link/list').fetch(
    new Request(`http://local/api/stratum-public-link/list?sessionId=${SID}`),
  )
  const listBody = await listRes.json()
  assert.equal(listRes.status, 200)
  assert.equal(listBody.ok, true)
  assert.equal(listBody.items.length, 1)
  assert.equal(listBody.items[0].token, TOKEN)
  assert.equal(listBody.items[0].active, true)

  const revRes = await routes.get('/api/stratum-public-link/revoke').fetch(
    new Request('http://local/api/stratum-public-link/revoke', { method: 'POST', body: JSON.stringify({ token: TOKEN }) }),
  )
  assert.equal(revRes.status, 200)
  assert.equal((await revRes.json()).revoked, true)
  assert.equal(existsSync(join(publicDir, `${TOKEN}.html`)), false)
  assert.equal(existsSync(join(publicDir, `${TOKEN}.json`)), false)
  assert.equal(existsSync(join(publicDir, `${'R'.repeat(24)}.html`)), true)
  assert.equal(readFileSync(join(publicDir, `${'R'.repeat(24)}.txt`), 'utf8'), 'x')
  rmSync(root, { recursive: true, force: true })
})

test('revoke rejects malformed token', async () => {
  const root = fixtureRoot()
  const { ctx, routes } = fixtureCtx()
  apply(ctx, { root, publicDir: join(root, 'public') })
  const res = await routes.get('/api/stratum-public-link/revoke').fetch(
    new Request('http://local/api/stratum-public-link/revoke', { method: 'POST', body: JSON.stringify({ token: '../x' }) }),
  )
  assert.equal(res.status, 400)
  assert.equal((await res.json()).error, 'bad-token')
  rmSync(root, { recursive: true, force: true })
})
