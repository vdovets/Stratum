/**
 * @file scripts/api-manifest-versions.test.mjs
 * @role Каталог Stratum API v1: manifest.package/version и openapi info.version совпадают с package.json плагина.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const INFRA = join(ROOT, 'infra')

const readJson = file => JSON.parse(readFileSync(file, 'utf8'))

test('api/manifest.json и openapi.json совпадают с package.json своего плагина', () => {
  const dirs = readdirSync(INFRA, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(name => existsSync(join(INFRA, name, 'api', 'manifest.json')))
  assert.ok(dirs.length >= 7, 'ожидаем минимум 7 api-манифестов')
  for (const name of dirs) {
    const pluginDir = join(INFRA, name)
    const manifest = readJson(join(pluginDir, 'api', 'manifest.json'))
    const pkg = readJson(join(pluginDir, 'package.json'))
    assert.equal(manifest.package, pkg.name, name + ': manifest.package')
    assert.equal(manifest.version, pkg.version, name + ': manifest.version')
    const openapiPath = join(pluginDir, 'api', manifest.openapi || 'openapi.json')
    if (existsSync(openapiPath)) {
      const openapi = readJson(openapiPath)
      assert.equal(openapi.info?.version, pkg.version, name + ': openapi info.version')
    }
  }
})
