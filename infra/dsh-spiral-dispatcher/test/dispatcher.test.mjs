import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const clientPath = join(ROOT, 'lib/client.js')
const host = await import('../lib/index.js')

test('client bundle: новая личность, вкладка «Очередь» и read-only API диспетчерской', () => {
  const s = readFileSync(clientPath, 'utf8')
  assert.match(s, /id: "@stratum\/spiral-dispatcher"/)
  assert.match(s, /"card\.title": "Диспетчерская"/)
  assert.match(s, /"panel\.title": "Диспетчерская"/)
  assert.match(s, /"panel\.tab\.manage": "Сессии"/)
  assert.match(s, /"panel\.tab\.dispatch": "Очередь"/)
  assert.match(s, /const TAB_DISPATCH = "dms-tab-dispatch"/)
  assert.match(s, /function DispatcherQueue\(/)
  assert.match(s, /const DISPATCHER_QUEUE_API = "\/api\/stratum-spiral-home\/dispatcher"/)
  assert.match(s, /data-spiral-dispatcher-queue/)
  assert.match(s, /data-dispatcher-filter/)
  assert.match(s, /const MANAGER_PANEL_ID = "spiral-dispatcher"/)
  assert.doesNotMatch(s, /runAutopilot|autopilot/i, 'панель не запускает автопилот')
  assert.match(s, /\/spiral-dispatcher\/api/, 'контракт API скелета сохранён')
  assert.match(s, /dictionaries\$1\[dispatcherLang\(\)\]/)
  assert.match(s, /dictionaries\[dispatcherLang\(\)\]/)
  assert.match(s, /"panel\.tab\.cleanup": "Очистка"/)
  assert.match(s, /"manage\.cleanup\.title": "Очистка"/)
  assert.match(s, /"manage\.open\.dismiss": "Закрыть подсказку"/)
  assert.doesNotMatch(s, /\?\? "删除会话"|\?\? "未知原因"|\?\? "确认删除"/)
})

function fakeDocument(lang = 'ru') {
  return {
    documentElement: { lang },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({ dataset: {}, style: {}, setAttribute() {}, appendChild() {} }),
    head: { appendChild() {} },
    body: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
  }
}

function loadClient(lang = 'ru') {
  const code = readFileSync(clientPath, 'utf8')
  let exported = null
  const noop = () => {}
  const fakeReact = {
    createElement: (...args) => args,
    useState: (value) => [value, noop],
    useEffect: noop,
    useRef: (value) => ({ current: value }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_sub, get) => get(),
  }
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(def) {
          const req = (name) => {
            if (name === 'react') return fakeReact
            if (name === 'react-dom') return { createPortal: (node) => node }
            return {}
          }
          exported = def.factory(req)
        },
      },
    },
    document: fakeDocument(lang),
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Intl,
    Date,
    URL,
    navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({ ok: false, status: 503, json: async () => ({ ok: false }) }),
  }
  vm.runInNewContext(code, sandbox)
  return exported
}

test('client apply: регистрирует самостоятельную панель «Диспетчерская» (sidebar.panellist + main)', () => {
  const mod = loadClient('ru')
  assert.equal(typeof mod.apply, 'function')
  const registrations = []
  const slots = {
    inject(_name, fn) { return fn() },
    register(options) {
      registrations.push(options)
      return () => {}
    },
    subscribe() { return () => {} },
    entries() { return [] },
  }
  const ctx = {
    effect(fn) { fn() },
    get(name) {
      if (name === 'slots') return slots
      if (name === 'locale') return { register: () => () => {} }
      if (name === 'layout') return { selectPanel() {} }
      if (name === 'uiWorkspace') return { openSession() {} }
      if (name === 'sessions') return {}
      return undefined
    },
    inject() {},
  }
  mod.apply(ctx)
  const panel = registrations.find((r) => r.name === 'sidebar.panellist' && r.id === 'spiral-dispatcher')
  assert.ok(panel, 'панель зарегистрирована в sidebar.panellist')
  const panelLabel = typeof panel.label === 'function' ? panel.label() : panel.label
  assert.equal(panelLabel, 'Диспетчерская')
  const main = registrations.find((r) => r.name === 'main' && r.key === 'spiral-dispatcher')
  assert.ok(main, 'главная область зарегистрирована key=spiral-dispatcher')
  assert.equal(registrations.some((r) => r.id === 'manage-session'), false, 'старый id панели не регистрируется')
})

test('host: session-catalog читает активные и архивные сессии через sessionQuery/registry', async () => {
  const home = mkdtempSync(join(tmpdir(), 'spiral-dispatcher-'))
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true, directDelete: false, columns: 3 }),
    dshHome: home,
    ctx: { get: () => undefined },
    registry: () => ({ archivedSessionIds: ['s2'] }),
    sessionQuery: () => ({
      listSessions: async () => [
        { header: { id: 's1', cwd: '/workspace', createdAt: 1000 } },
        { header: { id: 's2', cwd: '/workspace', createdAt: 2000 } },
      ],
    }),
    tombstones: new Map(),
    tombstonesFile: join(home, 'tombstones.jsonl'),
    titles: undefined,
    log: () => {},
  }
  const out = await host.handleMethod('session-catalog', {}, runtime)
  assert.equal(out.ok, true)
  const byId = new Map(out.items.map((x) => [x.sessionId, x]))
  assert.equal(byId.get('s1').archived, false)
  assert.equal(byId.get('s2').archived, true)
  assert.equal(out.pending, 2, 'заголовки без проекций ждут потокового добора')
})

test('host: favorites set/list — обратимый JSON-файл под dshHome, без сети', async () => {
  const home = mkdtempSync(join(tmpdir(), 'spiral-dispatcher-'))
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true, directDelete: false, columns: 3 }),
    dshHome: home,
    ctx: { get: () => undefined },
    registry: () => ({ archivedSessionIds: [] }),
    sessionQuery: () => ({ listSessions: async () => [] }),
    tombstones: new Map(),
    titles: undefined,
    log: () => {},
  }
  const set = await host.handleMethod('session-history-favorite-set', { sessionId: 's1', favorite: true }, runtime)
  assert.equal(set.ok, true)
  assert.equal(set.total, 1)
  const list = await host.handleMethod('session-history-favorites-list', {}, runtime)
  assert.deepEqual(list.favorites, ['s1'])
  const unset = await host.handleMethod('session-history-favorite-set', { sessionId: 's1', favorite: false }, runtime)
  assert.equal(unset.ok, true)
  assert.equal(unset.total, 0)
})

test('host: archive/unarchive через registry не требуют сети и возвращают счётчики', async () => {
  const archived = new Set()
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true, directDelete: false, columns: 3 }),
    dshHome: '/tmp/unused-spiral-dispatcher',
    ctx: { get: () => undefined },
    registry: () => ({
      archivedSessionIds: archived,
      archiveSession: async (id) => { archived.add(id) },
      unarchiveSession: async (id) => { archived.delete(id) },
    }),
    events: { emit() {} },
    sessionQuery: () => ({ listSessions: async () => [] }),
    tombstones: new Map(),
    titles: { invalidateAll() {} },
    log: () => {},
  }
  const a = await host.handleMethod('session-history-archive', { sessionIds: ['s1'] }, runtime)
  assert.equal(a.ok, true)
  assert.equal(a.added, 1)
  assert.equal(archived.has('s1'), true)
  const u = await host.handleMethod('session-history-prune', { sessionIds: ['s1'] }, runtime)
  assert.equal(u.ok, true)
  assert.equal(u.removed, 1)
  assert.equal(archived.has('s1'), false)
})

test('host: неизвестный метод/нет id не падают и не выдумывают успех', async () => {
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true, directDelete: false, columns: 3 }),
    dshHome: '/tmp/unused-spiral-dispatcher',
    ctx: { get: () => undefined },
    registry: () => ({ archivedSessionIds: [] }),
    sessionQuery: () => ({ listSessions: async () => [] }),
    tombstones: new Map(),
    log: () => {},
  }
  const unknown = await host.handleMethod('no-such-method', {}, runtime)
  assert.equal(unknown.ok, false)
  const bad = await host.handleMethod('session-history-favorite-set', { sessionId: 's1' }, runtime)
  assert.equal(bad.ok, false)
  const off = await host.methodEnabled('session-health-status', { enabled: true, historyFiles: true, healthCheck: false })
  assert.equal(off, false)
})
