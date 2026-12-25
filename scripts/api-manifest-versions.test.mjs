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
  assert.equal(dirs.length, 14, 'ожидаем 14 api-манифестов')
  const names = new Set()
  const prefixes = new Set()
  for (const name of dirs) {
    const pluginDir = join(INFRA, name)
    const manifest = readJson(join(pluginDir, 'api', 'manifest.json'))
    const pkg = readJson(join(pluginDir, 'package.json'))
    assert.equal(manifest.package, pkg.name, name + ': manifest.package')
    assert.equal(manifest.version, pkg.version, name + ': manifest.version')
    assert.ok(String(manifest.prefix).startsWith('/api/stratum/v1/'), name + ': prefix')
    assert.ok(!names.has(manifest.name), name + ': имя plugin в каталоге уникально')
    names.add(manifest.name)
    assert.ok(!prefixes.has(manifest.prefix), name + ': prefix уникален')
    prefixes.add(manifest.prefix)
    const openapiPath = join(pluginDir, 'api', manifest.openapi || 'openapi.json')
    assert.ok(existsSync(openapiPath), name + ': нет файла openapi')
    const openapi = readJson(openapiPath)
    assert.equal(openapi.info?.version, pkg.version, name + ': openapi info.version')
    for (const route of manifest.routes || []) {
      const [method, routePath] = String(route).split(/\s+/)
      assert.ok(openapi.paths?.[routePath]?.[String(method).toLowerCase()], name + ': openapi не описывает ' + route)
    }
  }
})
