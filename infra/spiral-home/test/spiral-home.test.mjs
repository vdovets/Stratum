import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')

test('i18n: ru/en паритет ключей и без китайского в ru', () => {
  const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flatten(v, prefix + k + '.') : [[prefix + k, v]])
  const ru = new Map(flatten(JSON.parse(read('locale/ru.json'))))
  const en = new Map(flatten(JSON.parse(read('locale/en.json'))))
  assert.deepEqual([...en.keys()].filter((k) => !ru.has(k)), [], 'в ru не хватает ключей en')
  assert.deepEqual([...ru.keys()].filter((k) => !en.has(k)), [], 'в en не хватает ключей ru')
  for (const [key, value] of ru) assert.ok(!/[\u3400-\u9fff]/.test(String(value)), 'ru.' + key + ' содержит китайский')
})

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

test('home links to the six portal sections and stays GET-only except selfdev/updates/finance refresh POST', () => {
  const client = read('client.js')
  for (const path of ['/program.html', '/coordination.html', '/spiral.html', '/journal.html', '/tools.html', '/sessions.html']) {
    assert.ok(client.includes(`'${path}'`), path)
  }
  assert.ok(!client.includes('iframe'), 'v0 does not embed the portal')
  assert.match(client, /const API = '\/api\/stratum-spiral-home\/state'/)
  assert.equal((client.match(/fetch\(/g) || []).length, 13, 'same-origin snapshot/finance/getJson/postJson/i18n requests')
  assert.match(client, /const FINANCE_API = '\/api\/stratum-spiral-home\/finance'/)
  for (const banned of ['child_process', 'eval(', 'new Function', 'XMLHttpRequest', 'WebSocket', 'import(']) {
    assert.ok(!client.includes(banned), banned)
  }
})

test('handoff tab: compaction reason and safe button order', () => {
  const client = read('client.js')
  assert.ok(client.includes('контекст уже сжимался'))
  assert.ok(client.includes('сжатий'))
  assert.ok(client.indexOf("if (!actions.startSessionPrompt)") < client.indexOf("postJson('/api/stratum-session-handoff/make'"))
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
    assert.ok(JSON.stringify(tree).includes('Математика внутри'))
  } finally {
    globalThis.window = previous
  }
})

test('Spiral UI has browser-like tabs and the planet brand', () => {
  const client = read('client.js')
  assert.ok(!client.includes('Живая схема'), 'карта плана была дублем Обзора и убрана')
  assert.ok(client.includes("role: 'tablist'"))
  assert.ok(client.includes('data-spiral-map'))
  assert.ok(client.includes("setTab(item.id)"))
  assert.ok(client.includes('stage.id === current'))
  assert.ok(client.includes('snapshot.claims'))
})

test('active tab is stored in the URL (?tab=...) and restored on load', async () => {
  const client = read('client.js')
  assert.ok(client.includes("new URLSearchParams(window.location.search).get('tab')"))
  assert.ok(client.includes("url.searchParams.set('tab', tab)"))
  assert.ok(client.includes("url.searchParams.delete('tab')"))
  assert.ok(client.includes("window.history.replaceState(null, '', url.pathname + url.search + url.hash)"))
  assert.ok(client.includes("window.addEventListener('popstate'"))
  assert.ok(client.includes('writeTabToLocation(tabFromLocation())'))
  const previous = globalThis.window
  let loaded
  const writes = []
  globalThis.window = {
    __ModuleLoader__: { load: (module) => { loaded = module } },
    location: { href: 'https://agents.offlinenet.io/?tab=economy', search: '?tab=economy' },
    history: { replaceState: (_state, _title, url) => writes.push(url) },
  }
  try {
    const url = new URL('../client.js', import.meta.url).href + '?t=' + Date.now() + '-tab'
    await import(url)
    const React = {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useEffect: () => {},
      useRef: () => ({ current: null }),
      useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory(() => React)
    assert.equal(plugin.__test.tabFromLocation(), 'economy')
    globalThis.window.location.search = '?tab=bogus'
    assert.equal(plugin.__test.tabFromLocation(), 'overview')
    globalThis.window.location.search = ''
    plugin.__test.writeTabToLocation('economy')
    assert.deepEqual(writes, ['/?tab=economy'])
    plugin.__test.writeTabToLocation('overview')
    assert.deepEqual(writes, ['/?tab=economy', '/'])
  } finally {
    globalThis.window = previous
  }
})

test('finance: unpriced class shows dash and refresh button is wired', async () => {
  const client = read('client.js')
  assert.ok(client.includes('data-spiral-finance-refresh'))
  assert.ok(client.includes('FINANCE_REFRESH_API'))
  assert.ok(client.includes('function financeClassShare'))
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (module) => { loaded = module } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now() + '-finance')
    const React = {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useEffect: () => {}, useRef: () => ({ current: null }), useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory(() => React)
    assert.equal(plugin.__test.financeClassShare({ costUsd: null }, 10), null)
    assert.equal(plugin.__test.financeClassShare({ costUsd: 5 }, 10), 0.5)
    assert.equal(plugin.__test.financeClassShare({ costUsd: 5 }, 0), 0)
  } finally {
    globalThis.window = previous
  }
})

test('economy and updates tabs offer retry after local request error', async () => {
  const client = read('client.js')
  assert.ok(client.includes('function RetryError'))
  assert.ok(client.includes("'data-spiral-retry': retryId"))
  assert.ok(client.includes("retryId: 'economy'"))
  assert.ok(client.includes("retryId: 'updates'"))
  assert.ok((client.match(/h\(RetryError/g) || []).length >= 4)
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (module) => { loaded = module } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now() + '-retry')
    const React = {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useEffect: () => {}, useRef: () => ({ current: null }), useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory(() => React)
    let clicked = 0
    const tree = plugin.__test.RetryError({ error: 'boom', retryId: 'economy', onRetry: () => { clicked += 1 }, disabled: true })
    const find = (node, pred) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) {
        for (const item of node) { const r = find(item, pred); if (r) return r }
        return null
      }
      if (pred(node)) return node
      for (const child of node.children || []) { const r = find(child, pred); if (r) return r }
      return null
    }
    const button = find(tree, (n) => n.type === 'button')
    assert.ok(button)
    assert.equal(button.props['data-spiral-retry'], 'economy')
    assert.equal(button.props.disabled, true)
    assert.equal(button.children[0], 'Повторить')
    button.props.onClick()
    assert.equal(clicked, 1)
    const alert = find(tree, (n) => n.type === 'p')
    assert.equal(alert.props.role, 'alert')
    assert.equal(alert.children[0], 'boom')
  } finally {
    globalThis.window = previous
  }
})

test('E6.4 i18n: языковой пакет и переключатель без влияния на ядро', () => {
  const client = read('client.js')
  assert.ok(client.includes('/api/stratum-spiral-home/i18n'))
  assert.ok(client.includes('data-spiral-lang'))
  assert.ok(client.includes('Язык интерфейса'))
  assert.ok(client.includes('LanguageSection'))
  assert.ok(client.includes('spiral.lang'))
})

test('вкладки — единственная навигация: дублирующие сервисные кнопки и быстрое меню убраны', () => {
  const client = read('client.js')
  assert.equal(client.includes('data-spiral-service-buttons'), false)
  assert.equal(client.includes('data-spiral-quick-menu'), false)
  assert.equal(client.includes('SERVICE_BUTTONS'), false)
  assert.equal(client.includes('QUICK_MENU'), false)
  assert.ok(client.includes('data-spiral-brand'))
  assert.ok(client.includes('Математика внутри'))
  assert.ok(client.includes('data-spiral-slogan'))
  assert.ok(client.includes('nav[class*="panelList"]:has(button[aria-label="Spiral UI"]):has(button[aria-label="Диспетчерская"])'))
  assert.ok(client.includes('content: "Очередь и сессии"'))
  assert.ok(client.includes('data-spiral-lang-toggle'))
  assert.ok(client.includes('actions.setLocale'))
  assert.equal((client.match(/fetch\(/g) || []).length, 13)
})

test('plugins tab groups real registry plugins with search and keeps old tabs', () => {
  const client = read('client.js')
  assert.ok(client.includes("{ id: 'plugins', title: 'Плагины' }"))
  assert.ok(client.includes('data-spiral-plugins'))
  assert.ok(client.includes("type: 'search'"))
  assert.ok(client.includes('Открыть в реестре'))
  assert.ok(client.includes('Реестр плагинов пуст или недоступен'))
  assert.ok(client.includes("{ id: 'finance', title: 'Финансы' }"))
  assert.equal((client.match(/fetch(?:Impl)?\(/g) || []).length, 14)
  assert.ok(!client.includes('dangerouslySetInnerHTML'))
  assert.ok(!client.includes('innerHTML'))
})

test('tweaks tab lists presets with token price, cache warning and new-session action', () => {
  const client = read('client.js')
  assert.ok(client.includes("{ id: 'tweaks', title: 'Пресеты' }"))
  assert.ok(client.includes('data-spiral-tweaks'))
  assert.ok(client.includes("h('h3', { style: S.h3 }, 'Пресеты')"))
  assert.ok(client.includes('prefix-кэш провайдера'))
  assert.ok(client.includes('токенов'))
  assert.ok(client.includes('Новая сессия в режиме'))
  assert.ok(client.includes('agentPreset: id'))
  assert.ok(client.includes('data-spiral-genui'))
  assert.ok(client.includes('data-spiral-genui-session'))
  assert.ok(client.includes('/api/stratum-genui-session/state'))
  assert.ok(client.includes('/api/stratum-genui-session/set'))
  assert.ok(client.includes('data-spiral-mcp-servers'))
  assert.ok(client.includes('/api/stratum-spiral-home/mcp-servers'))
  assert.ok(client.includes('/api/stratum-spiral-home/mcp/toggle'))
  assert.ok(client.includes('MCP-серверы шлюза'))
  assert.ok(client.includes('prefix-кэш не сбрасывается'))
  assert.ok(client.includes('/api/dsh-genui/prompt'))
  assert.ok(client.includes('prefix-кэш провайдера'))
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
  assert.equal((client.match(/fetch(?:Impl)?\(/g) || []).length, 14)
  assert.ok(client.includes('data-memory-health'))
  assert.ok(client.includes('Требует внимания'))
  assert.ok(client.includes('data-memory-attention'))
  assert.ok(client.includes('data-memory-sparkline'))
  assert.ok(client.includes('data-memory-tables'))
  assert.ok(client.includes('data-memory-telemetry'))
  assert.ok(client.includes('data-memory-stale-files'))
  assert.ok(client.includes('data-memory-translations'))
  assert.ok(client.includes('MemoryTranslations'))
  assert.ok(client.includes('Здоровье индексных таблиц'))
  assert.ok(client.includes('Телеметрия сборки'))
  assert.ok(client.includes('Файлы к пересборке'))
  assert.ok(client.includes('Копировать'))
  assert.ok(client.includes('Spiral UI'))
})

test('new tabs: claims, notes, events, selfdev, scheme, scripts, economy, checks, handoff; portal/history убраны', () => {
  const client = read('client.js')
  for (const tab of ['claims', 'notes', 'events', 'selfdev', 'scheme', 'scripts', 'economy', 'checks', 'handoff', 'updates']) {
    assert.ok(client.includes(`{ id: '${tab}'`), tab)
  }
  assert.ok(!client.includes("{ id: 'portal'"), 'portal tab removed')
  assert.ok(!client.includes("{ id: 'history'"), 'history tab removed')
  assert.ok(client.includes("{ id: 'tweaks', title: 'Пресеты' }"), 'tweaks renamed')
  assert.match(client, /data-spiral-selfdev/)
  assert.match(client, /data-spiral-scheme/)
  assert.match(client, /data-math-share/)
  assert.match(client, /Проверить здоровье сейчас/)
  assert.match(client, /data-spiral-scripts/)
  assert.match(client, /data-spiral-economy/)
  assert.match(client, /data-spiral-checks/)
  assert.match(client, /data-spiral-handoff/)
  assert.equal(client.includes('data-spiral-icons'), false, 'кнопки пиктограмм-спиралей убраны')
  assert.ok(client.includes('data-spiral-brand') && client.includes('Математика внутри'))
  assert.ok(client.includes('/api/stratum-token-tweaks/state'))
  assert.ok(client.includes("const GATE_API = '/api/stratum-spiral-home/gate'"))
  assert.ok(client.includes("const NOAI_API = '/api/stratum-spiral-home/noai'"))
  assert.ok(client.includes('/api/stratum-spiral-home/diet/state'))
  assert.ok(client.includes('/api/stratum-spiral-home/guards/facts'))
  assert.ok(client.includes('Диета AGENTS.md'))
  assert.ok(client.includes('Факты для стражей'))
  assert.ok(client.includes('Собрать факты'))
  assert.ok(client.includes('/api/stratum-session-handoff/make'))
  assert.ok(client.includes('Сделать переход'))
  assert.ok(client.includes('data-spiral-reglament'))
  assert.ok(client.includes('Создать PR с юнитом'))
  assert.ok(client.includes('data-spiral-watch'))
  assert.ok(client.includes('Лог-сторож'))
  assert.ok(client.includes('data-spiral-models-health'))
  assert.ok(client.includes('Модели по задачам'))
  assert.ok(client.includes('Кэш-здоровье'))
  assert.equal(client.includes('Каталог скиллов'), false, 'каталог скиллов живёт во вкладке Скилы, не в Твиках')
  assert.ok(client.includes('data-spiral-finance-extra'))
  assert.ok(client.includes('Бюджет, ROI, аномалии и экспорт'))
  assert.ok(client.includes('Экспорт (периоды МСК)'))
  assert.ok(client.includes('data-spiral-savings-reglament'))
  assert.ok(client.includes('/api/stratum-spiral-home/reglament'))
  assert.ok(client.includes('token-report --scheduled'))
  assert.ok(client.includes('docs/sessions/YYYY-MM-DD-<тема>.md'))
  assert.ok(client.includes('DSH не отдаёт /context/token-meter'))
  assert.ok(client.includes("target: 'docs'"))
  assert.ok(client.includes('/api/stratum-spiral-home/selfdev'))
  assert.ok(client.includes('/api/stratum-spiral-home/scheme'))
  assert.ok(client.includes('Математика вместо ИИ'))
  assert.ok(client.includes('логотип'))
  assert.ok(client.includes('/api/stratum-spiral-home/selfdev'))
  assert.ok(client.includes('/api/stratum-spiral-home/selfdev/set'))
  assert.ok(client.includes('/api/stratum-spiral-home/scheme'))
  assert.ok(client.includes('Математика вместо ИИ'))
  assert.ok(client.includes('логотип'))
  assert.ok(client.includes('data-spiral-updates'))
  assert.ok(client.includes('data-spiral-history'))
  assert.ok(client.includes('data-spiral-savings'))
  assert.ok(client.includes('data-selfdev-view'))
  assert.ok(client.includes('Только AGENTS'))
  assert.ok(client.includes('data-scheme-diagram'))
  assert.ok(client.includes('data-scheme-box'))
  assert.ok(client.includes('/api/stratum-spiral-home/updates'))
  assert.ok(client.includes('/api/stratum-spiral-home/updates/set'))
  assert.ok(client.includes('/api/stratum-spiral-home/economy'))
  assert.ok(client.includes('Подготовить систему к обновлению'))
  assert.ok(client.includes('Обновить DSH'))
})

test('dispatcher: openSession wired, filters work, candidates are manual only', async () => {
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (module) => { loaded = module } } }
  try {
    const url = new URL('../client.js', import.meta.url).href + '?t=' + Date.now() + '-dispatcher'
    await import(url)
    const React = {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useEffect: () => {}, useRef: () => ({ current: null }), useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory(() => React)
    const opened = []
    const ctx = {
      uiWorkspace: { startSession() {}, openSession: (id) => opened.push(id) },
      get: (name) => name === 'uiWorkspace' ? ctx.uiWorkspace : null,
      slots: { inject: (_name, callback) => callback(), register: () => null },
    }
    plugin.apply(ctx)
    plugin.__test.actions.openSession('session-1')
    assert.deepEqual(opened, ['session-1'])
    const sessions = [
      { sessionId: 's-a', updatedAt: 2, running: true, projections: { values: { title: 'Закрытие сессии про Perplexity мост', goal: { goal: { objective: 'мост Perplexity MCP' } } } } },
      { sessionId: 's-b', updatedAt: 1, projections: { values: { title: 'Другая тема' } } },
    ]
    const ranked = plugin.__test.sessionCandidates(sessions, { title: 'Perplexity MCP 2 — мост Stratum', file: 'docs/sessions/2026-12-07-perplexity-mcp-2.md' })
    assert.equal(ranked[0].id, 's-a')
    assert.ok(ranked.every((item) => item.id !== 'session-1'))
    const data = {
      quotas: { openPrs: 1, claims: 1, openQuestions: 1, byState: {} },
      limits: { openPrs: 2, activeClaims: 3, openQuestions: 5 },
      works: [
        { order: 1, rank: 2, kind: 'ready', title: 'Работа A', file: 'docs/sessions/a.md', session: 'session-a', state: 'ready', reason: 'PR зелёный', debts: { present: true, open: 2 } },
        { order: 2, rank: 3, kind: 'active', title: 'Работа B', file: 'docs/sessions/b.md', session: '', state: 'active', reason: 'старейшая' },
      ],
      worksTotal: 2,
      prs: [{ number: 840, title: 'PR A', branch: 'feat/a', url: 'https://github.com/vdovets/Stratum/pull/840', checks: 'success', review: 'approved', card: 'docs/sessions/a.md', session: 'session-a' }],
      claims: [{ id: 'c1', session: 'session-b', topic: 'Работа B', paths: ['docs/'], ttl: 90, ageMin: 5, remainingMin: 85 }],
      questions: [{ id: 'q1', text: 'A или B?', status: 'open', ttlDays: 3, card: 'docs/sessions/a.md', options: ['A', 'B'], recommend: 'A', session: 'session-c' }],
      source: 'test', generatedAt: new Date().toISOString(), errors: [],
    }
    const calls = { filter: [], work: [], claim: [], session: [] }
    const ui = { filter: 'all', onFilter: (v) => calls.filter.push(v), onOpenWork: (w) => calls.work.push(w), onOpenClaim: (c) => calls.claim.push(c), onOpenSession: (id) => calls.session.push(id) }
    const tree = plugin.__test.renderDispatcherBody(data, ui)
    const text = JSON.stringify(tree)
    assert.match(text, /1\. Работа A/)
    assert.match(text, /2\. Работа B/)
    assert.match(text, /долги открыты: 2/)
    const find = (node, pred) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) { for (const item of node) { const hit = find(item, pred); if (hit) return hit } return null }
      if (pred(node)) return node
      if (node.children) { for (const child of node.children) { const hit = find(child, pred); if (hit) return hit } }
      return null
    }
    const filterPr = find(tree, (node) => node.props && node.props['data-dispatcher-filter'] === 'pr')
    assert.ok(filterPr && typeof filterPr.props.onClick === 'function')
    filterPr.props.onClick()
    assert.deepEqual(calls.filter, ['pr'])
    const workRow = find(tree, (node) => node.props && node.props['data-dispatcher-work'] === 'docs/sessions/a.md')
    assert.ok(workRow && typeof workRow.props.onDoubleClick === 'function')
    workRow.props.onDoubleClick()
    assert.equal(calls.work.length, 1)
    assert.equal(calls.work[0].session, 'session-a')
    assert.match(JSON.stringify(plugin.__test.renderDispatcherBody(data, { ...ui, filter: 'claims' })), /Работа B/)
    assert.match(JSON.stringify(plugin.__test.renderDispatcherBody(data, { ...ui, filter: 'pr' })), /#840/)
    const qTree = JSON.stringify(plugin.__test.renderDispatcherBody(data, { ...ui, filter: 'questions' }))
    assert.match(qTree, /A или B\?/)
    assert.match(qTree, /варианты: A \| B/)
    const debtsTree = plugin.__test.renderDispatcherBody({ ...data, ledger: { present: true, open: 1, source: 'inbox/duty/ledger.md', items: [{ line: 235, priority: 'P3', date: '2026-12-13', what: 'пример долга', details: 'подробности', importance: 'Не срочно', purpose: 'зачем' }] } }, { ...ui, filter: 'debts' })
    assert.ok(find(debtsTree, (node) => node.props && node.props['data-dispatcher-filter'] === 'debts'), 'фильтр «Долги» в поповере')
    assert.ok(find(debtsTree, (node) => node.props && node.props['data-dispatcher-debt'] === 235), 'карточка долга в поповере')
    assert.match(JSON.stringify(debtsTree), /Что это: пример долга/)
    const pickTree = plugin.__test.renderDispatcherBody(data, { ...ui, filter: 'all', pick: { key: 'docs/sessions/b.md', loading: false, error: '', candidates: [{ id: 's-x', title: 'Сессия X', goal: '', updatedAt: 0, running: false, score: 2 }] } })
    const candRow = find(pickTree, (node) => node.props && node.props['data-dispatcher-candidate'] === 's-x')
    assert.ok(candRow, 'кандидат показан')
    assert.match(JSON.stringify(pickTree), /выберите вручную/i)
    const candButtons = []
    const collect = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(collect); return }
      if (node.props && node.props['data-dispatcher-open'] && typeof node.props.onClick === 'function') candButtons.push(node)
      if (node.children) node.children.forEach(collect)
    }
    collect(candRow)
    assert.ok(candButtons.length > 0)
    candButtons[0].props.onClick()
    assert.ok(calls.session.includes('s-x'))
    assert.match(JSON.stringify(plugin.__test.renderDispatcherBody(data, { ...ui, pick: { key: 'docs/sessions/b.md', loading: false, error: 'boom: session/list', candidates: [] } })), /boom: session\/list/)
    const reqCalls = []
    const fakeFetch = async (url, options) => {
      reqCalls.push({ url, body: JSON.parse(options.body) })
      return { ok: true, status: 200, json: async () => ({ type: 'server-response', result: { ok: true, value: { items: [{ sessionId: 's-live', projections: { values: { title: 'Живая' } } }] } } }) }
    }
    const items = await plugin.__test.requestSessionList(fakeFetch)
    assert.equal(items[0].sessionId, 's-live')
    assert.equal(reqCalls[0].url, '/api/session/list')
    assert.equal(reqCalls[0].body.method, 'session/list')
    await assert.rejects(() => plugin.__test.requestSessionList(async () => ({ ok: false, status: 500, json: async () => ({ type: 'server-response', result: { ok: false, error: { message: 'boom-net' } } }) })), /boom-net/)
  } finally {
    globalThis.window = previous
  }
})


test('веб-карточка approval: pending с reason и кнопки Разрешить/Отклонить', async () => {
  const client = read('client.js')
  assert.ok(client.includes('data-spiral-approvals'))
  assert.ok(client.includes("'data-approval-allow'"))
  assert.ok(client.includes("'data-approval-reject'"))
  assert.ok(client.includes("snapshot.approvals"))
  const previous = globalThis.window
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (module) => { loaded = module } } }
  try {
    await import(new URL('../client.js', import.meta.url).href + '?t=' + Date.now() + '-approvals')
    const React = {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useEffect: () => {}, useRef: () => ({ current: null }), useState: (value) => [value, () => {}],
    }
    const plugin = loaded.factory(() => React)
    const calls = []
    const tree = plugin.__test.ApprovalsCard({ approvals: [{ id: 'apr-abc', action: 'reglament-propose:t1', reason: 'черновик юнита', expiresAt: Date.now() + 60000, expired: false }], onDecide: (id, decision) => calls.push([id, decision]) })
    const find = (node, pred) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) { for (const item of node) { const r = find(item, pred); if (r) return r } return null }
      if (pred(node)) return node
      for (const child of node.children || []) { const r = find(child, pred); if (r) return r }
      return null
    }
    const allow = find(tree, (n) => n.props && n.props['data-approval-allow'] === 'apr-abc')
    const reject = find(tree, (n) => n.props && n.props['data-approval-reject'] === 'apr-abc')
    assert.ok(allow); assert.ok(reject)
    allow.props.onClick(); reject.props.onClick()
    assert.deepEqual(calls, [['apr-abc', 'allow'], ['apr-abc', 'reject']])
    assert.ok(JSON.stringify(tree).includes('черновик юнита'))
  } finally { globalThis.window = previous }
})
