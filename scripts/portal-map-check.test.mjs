/**
 * @file scripts/portal-map-check.test.mjs
 * @role Сверка страниц портала: страница видна в карте и имеет номер в реестре.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkPages, mapPages, pagesFromRegistry, readSources, registryPages } from './portal-map-check.mjs'

const BUILD = "VERSIONS_PAGE = 'versions.html'\n"
const REGISTRY_JSON = JSON.stringify({ groups: ['Панель', 'Контроль'], pages: [
  { slug: 'index.html', title: 'панель', group: 'Панель', source: 'docs/portal/index_body.html', checked: '2026-12-12' },
  { slug: 'tasks.html', title: 'задачи', group: 'Контроль', source: 'docs/tasks/registry.json', checked: '2026-12-12' },
] })

const MAP = '| `/tasks.html` | задачи |\n| `/versions.html` | версии |\n| `/` | панель |\n'
const REGISTRY = '| PR-55 | `/tasks.html` | задачи | ✅ |\n| PR-48 | `versions.html` | версии | ✅ |\n'

test('pagesFromRegistry: реестр + VERSIONS_PAGE, index.html не страница', () => {
  assert.deepEqual(pagesFromRegistry(REGISTRY_JSON, BUILD), ['tasks.html', 'versions.html'])
})

test('mapPages и registryPages: читают только строки таблиц', () => {
  assert.deepEqual([...mapPages(MAP)], ['tasks.html', 'versions.html'])
  assert.deepEqual([...registryPages(REGISTRY)], ['tasks.html', 'versions.html'])
})

test('checkPages: страница без строки карты и без номера — две ошибки', () => {
  const errors = checkPages({ pages: ['tasks.html', 'versions.html'], inMap: new Set(['tasks.html']), inRegistry: new Set(['tasks.html']) })
  assert.equal(errors.length, 2)
  assert.match(errors.join(' '), /versions\.html: нет строки в docs\/portal-map\.md/)
  assert.match(errors.join(' '), /versions\.html: нет номера PR-… в docs\/recon\/registry\.md/)
})

test('checkPages: всё на месте — пусто', () => {
  const both = new Set(['tasks.html', 'versions.html'])
  assert.deepEqual(checkPages({ pages: ['tasks.html', 'versions.html'], inMap: both, inRegistry: both }), [])
})

test('checkPages: строка карты без страницы в реестре — ошибка', () => {
  const errors = checkPages({ pages: ['tasks.html'], inMap: new Set(['tasks.html', 'mysli.html']), inRegistry: new Set(['tasks.html']) })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /mysli\.html: строка в карте, а страницы в реестре нет/)
})

test('readSources: берёт файлы из корня', () => {
  const root = mkdtempSync(join(tmpdir(), 'portal-map-'))
  try {
    mkdirSync(join(root, 'docs', 'portal'), { recursive: true })
    mkdirSync(join(root, 'docs', 'recon'), { recursive: true })
    writeFileSync(join(root, 'docs', 'portal', 'build.py'), BUILD)
    writeFileSync(join(root, 'docs', 'portal', 'registry.json'), REGISTRY_JSON)
    writeFileSync(join(root, 'docs', 'portal-map.md'), MAP)
    writeFileSync(join(root, 'docs', 'recon', 'registry.md'), REGISTRY)
    const { build, registryJson, map, registry } = readSources(root)
    assert.deepEqual(pagesFromRegistry(registryJson, build), ['tasks.html', 'versions.html'])
    assert.equal(mapPages(map).size, 2)
    assert.equal(registryPages(registry).size, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
