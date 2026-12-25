/**
 * Contract test: plugin version and store version must not be confused, and
 * VERSION/package.json/api manifest/api OpenAPI must agree.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { apply, VERSION } from '../index.js'
import { STORE_VERSION } from '../store.js'

const ROOT = new URL('../', import.meta.url)
const readJson = file => JSON.parse(readFileSync(new URL(file, ROOT), 'utf8'))

function fakeContext(routes) {
  return {
    logger: { warn() {}, info() {} },
    effect(fn) { fn() },
    connection: { fetch: { register(route) { routes.push(route); return () => {} } } },
  }
}

test('VERSION совпадает с package.json, api/manifest.json и openapi.json', () => {
  const pkg = readJson('package.json')
  const manifest = readJson('api/manifest.json')
  const openapi = readJson('api/openapi.json')
  assert.equal(VERSION, pkg.version)
  assert.equal(manifest.version, pkg.version)
  assert.equal(openapi.info?.version, pkg.version)
})

test('state отдаёт version плагина и storeVersion хранилища', async () => {
  const routes = []
  apply(fakeContext(routes), { dshHome: mkdtempSync(join(tmpdir(), 'folders-contract-')) })
  const stateRoute = routes.find(route => route.path.endsWith('/state'))
  assert.ok(stateRoute)
  const response = await stateRoute.fetch()
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.version, VERSION)
  assert.equal(body.storeVersion, STORE_VERSION)
  assert.deepEqual(body.folders, [])
  assert.deepEqual(body.assignments, {})
})

test('action не затирает version версией хранилища', async () => {
  const routes = []
  apply(fakeContext(routes), { dshHome: mkdtempSync(join(tmpdir(), 'folders-contract-')) })
  const actionRoute = routes.find(route => route.path.endsWith('/action'))
  assert.ok(actionRoute)
  const request = new Request('http://local/api/stratum-folders/action', {
    method: 'POST',
    body: JSON.stringify({ action: 'create-folder', workspaceId: 'workspace', name: 'Тест' }),
  })
  const response = await actionRoute.fetch(request)
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.version, VERSION)
  assert.equal(body.storeVersion, STORE_VERSION)
  assert.equal(body.folders.length, 1)
  assert.ok(body.folder?.id)
})
