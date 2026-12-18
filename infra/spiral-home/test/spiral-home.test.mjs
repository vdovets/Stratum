import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')

test('manifest: host route, sidebar and layout injection', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@stratum/spiral-home')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'))
  assert.match(read('cordis.patch.yml'), /id: stratum-spiral-home/)
  for (const file of ['index.js', 'client.js', 'icon.svg', 'README.md', 'LICENSE']) {
    assert.ok(existsSync(join(ROOT, file)), file)
  }
})

test('sidebar entry Spiral is above Plugins and Automation tasks', () => {
  const client = read('client.js')
  const order = Number(client.match(/const ORDER = (-?\d+)/)?.[1])
  assert.ok(Number.isInteger(order) && order < 0, 'Spiral must sort before Plugins (0)')
  assert.match(client, /const PANEL_ID = 'spiral'/)
  assert.match(client, /ctx\.slots\.inject\('sidebar\.panellist', \(\) => ctx\.slots\.register\(\{[\s\S]*?id: PANEL_ID,[\s\S]*?order: ORDER,[\s\S]*?label: 'Spiral UI'/)
})

test('main panel is keyed spiral and has a fullscreen control', () => {
  const client = read('client.js')
  assert.match(client, /ctx\.slots\.inject\('main'/)
  assert.match(client, /key: PANEL_ID/)
  assert.match(client, /requestFullscreen\(\)/)
  assert.match(client, /exitFullscreen\(\)/)
  assert.match(client, /fullscreenchange/)
})

test('home links to the six portal sections and stays read-only', () => {
  const client = read('client.js')
  for (const path of ['/program.html', '/coordination.html', '/spiral.html', '/journal.html', '/tools.html', '/sessions.html']) {
    assert.ok(client.includes(`'${path}'`), path)
  }
  assert.ok(!client.includes('iframe'), 'v0 does not embed the portal')
  assert.match(client, /const API = '\/api\/stratum-spiral-home\/state'/)
  assert.equal((client.match(/fetch\(/g) || []).length, 4, 'four same-origin read-only requests')
  assert.match(client, /const FINANCE_API = '\/api\/stratum-spiral-home\/finance'/)
  for (const banned of ['child_process', 'eval(', 'new Function', 'XMLHttpRequest', 'WebSocket', 'import(']) {
    assert.ok(!client.includes(banned), banned)
  }
})

test('client module is syntactically valid', () => {
  const result = spawnSync(process.execPath, ['--check', join(ROOT, 'client.js')], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})

test('client factory registers real sidebar and main slots', async () => {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (module) => { loaded = module } } }
  try {
    const url = new URL('../client.js', import.meta.url).href + '?t=' + Date.now()
    await import(url)
    assert.equal(loaded.id, '@stratum/spiral-home')
    const React = {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useEffect: () => {},
      useRef: () => ({ current: null }),
      useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory((name) => {
      assert.equal(name, 'react')
      return React
    })
    const calls = []
    const ctx = {
      slots: {
        inject: (_name, callback) => callback(),
        register: (options, component) => {
          calls.push({ options, component })
          return component
        },
      },
    }
    plugin.apply(ctx)
    const sidebar = calls.find((call) => call.options.name === 'sidebar.panellist')
    const main = calls.find((call) => call.options.name === 'main')
    assert.equal(sidebar.options.id, 'spiral')
    assert.equal(sidebar.options.order, -10)
    assert.equal(sidebar.options.label, 'Spiral UI')
    assert.equal(main.options.key, 'spiral')
    assert.equal(typeof main.component, 'function')
    const tree = main.component()
    assert.ok(JSON.stringify(tree).includes('Плагины'))
    assert.ok(JSON.stringify(tree).includes('Живая схема'))
  } finally {
    globalThis.window = previous
  }
})

test('Spiral UI has browser-like tabs and a live map from the snapshot', () => {
  const client = read('client.js')
  assert.ok(client.includes('Живая схема'))
  assert.ok(client.includes("role: 'tablist'"))
  assert.ok(client.includes('data-spiral-map'))
  assert.ok(client.includes("setTab(item.id)"))
  assert.ok(client.includes('stage.id === current'))
  assert.ok(client.includes('snapshot.claims'))
})

test('plugins tab groups real registry plugins with search and keeps old tabs', () => {
  const client = read('client.js')
  assert.ok(client.includes("{ id: 'plugins', title: 'Плагины' }"))
  assert.ok(client.includes('data-spiral-plugins'))
  assert.ok(client.includes("type: 'search'"))
  assert.ok(client.includes('Открыть в реестре'))
  assert.ok(client.includes('Реестр плагинов пуст или недоступен'))
  assert.ok(client.includes('Живая схема'))
  assert.ok(client.includes("{ id: 'finance', title: 'Финансы' }"))
  assert.equal((client.match(/fetch\(/g) || []).length, 4)
  assert.ok(!client.includes('dangerouslySetInnerHTML'))
  assert.ok(!client.includes('innerHTML'))
})

test('tweaks tab lists presets with token price, cache warning and new-session action', () => {
  const client = read('client.js')
  assert.ok(client.includes("{ id: 'tweaks', title: 'Твики' }"))
  assert.ok(client.includes('data-spiral-tweaks'))
  assert.ok(client.includes("h('h3', { style: S.h3 }, 'Пресеты')"))
  assert.ok(client.includes('prefix-кэш провайдера'))
  assert.ok(client.includes('токенов'))
  assert.ok(client.includes('Новая сессия в режиме'))
  assert.ok(client.includes('agentPreset: id'))
  assert.ok(client.includes('workspace.startSession(undefined'))
  assert.ok(client.includes("inject: ['slots', 'uiWorkspace', 'remote']"))
})

test('memory tab has health rings and four memory-type tabs', () => {
  const client = read('client.js')
  assert.ok(client.includes("{ id: 'memory', title: 'Память' }"))
  assert.ok(client.includes('data-spiral-memory'))
  assert.ok(client.includes('Типы памяти'))
  assert.ok(client.includes('Кольца здоровья памяти'))
  assert.ok(client.includes('MemoryRings'))
  assert.ok(client.includes('MemoryTypePanel'))
  assert.ok(client.includes('Здоровье памяти и все слои'))
  assert.ok(client.includes('data-memory-type'))
  assert.ok(client.includes('Легенда колец'))
  assert.ok(client.includes('Последние замеры'))
  assert.equal((client.match(/fetch\(/g) || []).length, 4)
  assert.ok(client.includes('data-memory-health'))
  assert.ok(client.includes('Требует внимания'))
  assert.ok(client.includes('data-memory-attention'))
  assert.ok(client.includes('data-memory-sparkline'))
  assert.ok(client.includes('data-memory-tables'))
  assert.ok(client.includes('data-memory-telemetry'))
  assert.ok(client.includes('data-memory-stale-files'))
  assert.ok(client.includes('Здоровье индексных таблиц'))
  assert.ok(client.includes('Телеметрия сборки'))
  assert.ok(client.includes('Файлы к пересборке'))
  assert.ok(client.includes('Копировать'))
  assert.ok(client.includes('Spiral UI'))
})

test('dispatcher button and editorial tab are present, read-only', () => {
  const client = read('client.js')
  assert.ok(client.includes('Диспетчерская'))
  assert.ok(client.includes('data-spiral-dispatcher'))
  assert.ok(client.includes('data-spiral-editorial'))
  assert.ok(client.includes("const DISPATCHER_API = '/api/stratum-spiral-home/dispatcher'"))
  assert.ok(client.includes("const EDITORIAL_API = '/api/stratum-spiral-home/editorial'"))
  assert.ok(client.includes("id: 'editorial'"))
  assert.ok(client.includes('Редакция'))
})
