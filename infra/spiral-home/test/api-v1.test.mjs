import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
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
  assert.equal(manifests.plugins.length, 14)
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
  assert.ok(spec.paths['/api/stratum/v1/tags/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/session-handoff/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/genui-session/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/registry/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/agent-diet/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/ai-proxy/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/no-ai-window/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/one-gate/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-guards/facts']?.get)
  assert.ok(spec.paths['/api/stratum/v1/token-tweaks/state']?.get)
  assert.ok(spec.paths['/api/stratum/v1/vision-guard/state']?.get)
  assert.equal(Object.keys(spec.paths).length, 22)
  assert.equal(manifests.plugins.filter((p) => p.proxy === true).length, 12)
  assert.equal(spec.paths['/api/stratum/v1/dispatcher/queue']['x-stratum-plugin'], 'dispatcher')
  const catalog = buildCatalog(REPO, { version: 'test' })
  assert.equal(catalog.ok, true)
  assert.equal(catalog.count, 14)
  assert.ok(catalog.plugins.some((p) => p.name === 'spiral-guards' && p.routes.includes('GET /facts')))
  assert.ok(catalog.plugins.some((p) => p.name === 'spiral-home' && p.readOnly === false && p.permissions.includes('write-approval')))
  assert.ok(catalog.plugins.filter((p) => p.name !== 'spiral-home').every((p) => p.readOnly === true && p.permissions.includes('read')))
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/approval/request']?.post)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/approval/list']?.get)
  assert.ok(spec.paths['/api/stratum/v1/spiral-home/reglament/propose']?.post)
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
  assert.equal(list.length, 13)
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


test('api v1: proxy-манифест проксирует через внутренний listener с Host и cookie', async () => {
  const root = fakeRoot();
  const dir = join(root, 'infra', 'proxy');
  mkdirSync(join(dir, 'api'), { recursive: true });
  writeFileSync(join(dir, 'api', 'manifest.json'), JSON.stringify({ name: 'proxy', package: '@stratum/proxy', version: '1.0.0', prefix: '/api/stratum/v1/proxy', upstream: '/api/upstream', readOnly: true, proxy: true, permissions: ['read'], openapi: 'openapi.json', routes: ['GET /state'], health: '/api/stratum/v1/health' }));
  writeFileSync(join(dir, 'api', 'openapi.json'), JSON.stringify({ paths: { '/state': { get: { responses: { 200: { description: 'ok' } } } } } }));
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ url: req.url, host: req.headers.host, cookie: req.headers.cookie });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, from: 'upstream' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const routes = new Map();
    const ctx = { connection: { fetch: { register: (r) => { routes.set(r.path, r); return () => {}; } } }, webServer: { host: '127.0.0.1', port: server.address().port, protocol: 'http:' }, effect: (fn) => fn(), logger: null };
    const list = registerStratumApiV1(ctx, { root, version: '1', handlers: {} });
    assert.equal(list.length, 14);
    const route = routes.get('/api/stratum/v1/proxy/state');
    assert.ok(route);
    const res = await route.fetch(new Request('https://agents.offlinenet.io/api/stratum/v1/proxy/state?x=1', { headers: { cookie: 'sid=1' } }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, from: 'upstream' });
    assert.equal(seen[0].url, '/api/upstream/state?x=1');
    assert.equal(seen[0].host, 'agents.offlinenet.io');
    assert.equal(seen[0].cookie, 'sid=1');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
})
