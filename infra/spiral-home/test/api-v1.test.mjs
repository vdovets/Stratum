import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readApiManifests, buildOpenApi, buildCatalog, registerStratumApiV1 } from '../api-v1.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..', '..', '..')

function fakeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'stratum-api-v1-'))
  const dir = join(root, 'infra', 'demo')
  mkdirSync(join(dir, 'api'), { recursive: true })
  writeFileSync(join(dir, 'api', 'manifest.json'), JSON.stringify({
    name: 'demo', package: '@stratum/demo', version: '1.0.0', prefix: '/api/stratum/v1/demo',
    upstream: '/api/demo', readOnly: true, permissions: ['read'], openapi: 'openapi.json',
    routes: ['GET /hello'], health: '/api/stratum/v1/health',
  }))
  writeFileSync(join(dir, 'api', 'openapi.json'), JSON.stringify({
    paths: { '/hello': { get: { operationId: 'getHello', responses: { 200: { description: 'ok' } } } } },
  }))
  return root
}

test('api v1: манифесты плагинов и агрегатор OpenAPI', () => {
  const manifests = readApiManifests(REPO)
  assert.ok(manifests.plugins.length >= 2)
  assert.deepEqual(manifests.errors, [])
  assert.ok(manifests.plugins.some((p) => p.name === 'spiral-home'))
  assert.ok(manifests.plugins.some((p) => p.name === 'dispatcher'))
  const spec = buildOpenApi(REPO, { version: 'test' })
  assert.equal(spec.openapi, '3.1.0')
  assert.equal(spec.info.version, 'test')
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/i18n']?.get)
  assert.ok(spec.paths['/api/stratum/v1/dispatcher/queue']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/guards']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/noai']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/reglament']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/models-health']?.get)
  assert.equal(spec.paths['/api/stratum/v1/dispatcher/queue']['x-stratum-plugin'], 'dispatcher')
  const catalog = buildCatalog(REPO, { version: 'test' })
  assert.equal(catalog.ok, true)
  assert.ok(catalog.plugins.every((p) => p.readOnly === true && p.permissions.includes('read')))
})

test('api v1: битый манифест не валит агрегатор, а попадает в errors', () => {
  const root = fakeRoot()
  const bad = join(root, 'infra', 'broken')
  mkdirSync(join(bad, 'api'), { recursive: true })
  writeFileSync(join(bad, 'api', 'manifest.json'), JSON.stringify({ name: 'broken' }))
  const r = readApiManifests(root)
  assert.equal(r.plugins.length, 1)
  assert.ok(r.errors.some((e) => e.startsWith('broken:')))
  const catalog = buildCatalog(root)
  assert.equal(catalog.ok, false)
  assert.equal(catalog.plugins.length, 1)
})

test('api v1: маршруты openapi/plugins/health и read-only фасад с версией', async () => {
  const root = fakeRoot()
  const routes = new Map()
  const ctx = {
    connection: { fetch: { register: (r) => { routes.set(r.path, r); return () => {} } } },
    effect: (fn) => fn(),
    logger: null,
  }
  const handlers = {
    state: async () => new Response(JSON.stringify({ ok: true, from: 'state' }), { headers: { 'content-type': 'application/json' } }),
    i18n: async () => new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } }),
    dispatcherQueue: async () => new Response(JSON.stringify({ ok: true, source: 'queue' }), { headers: { 'content-type': 'application/json' } }),
  }
  const list = registerStratumApiV1(ctx, { root, version: '1', handlers })
  assert.equal(list.length, 10)
  assert.ok(routes.has('/api/stratum/v1/openapi.json'))
  assert.ok(routes.has('/api/stratum/v1/plugins'))
  assert.ok(routes.has('/api/stratum/v1/health'))
  const openapi = await (await routes.get('/api/stratum/v1/openapi.json').fetch()).json()
  assert.ok(openapi.paths['/api/stratum/v1/demo/hello'])
  const plugins = await (await routes.get('/api/stratum/v1/plugins').fetch()).json()
  assert.equal(plugins.plugins[0].name, 'demo')
  const health = await routes.get('/api/stratum/v1/health').fetch()
  assert.equal(health.status, 200)
  assert.equal((await health.json()).ok, true)
  const state = await routes.get('/api/stratum/v1/spiral-home/state').fetch()
  assert.equal(state.headers.get('x-stratum-api-version'), '1')
  assert.equal((await state.json()).from, 'state')
  const queue = await routes.get('/api/stratum/v1/dispatcher/queue').fetch()
  assert.equal((await queue.json()).source, 'queue')
  const missing = await routes.get('/api/stratum/v1/spiral-home/i18n').fetch()
  assert.equal(missing.status, 200)
})
