import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const clientPath = join(ROOT, 'lib/client.js')
const host = await import('../lib/index.js')

// Извлекает объектный литерал const <name> = { ... } без внешних парсеров.
function extractObjectSource(src, name) {
  const marker = 'const ' + name + ' = {'
  const at = src.indexOf(marker)
  assert.ok(at >= 0, 'нет ' + name)
  const start = at + marker.length - 1
  let depth = 0
  let quote = null
  for (let i = start; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === '\\') { i++; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '\x60') { quote = ch; continue }
    if (ch === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) break; i++; continue }
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, i + 1) }
  }
  throw new Error('не найден конец ' + name)
}
function keyParity(label, base, dict) {
  const missing = Object.keys(base).filter((k) => !(k in dict))
  assert.deepEqual(missing, [], label + ': нет ключей ' + missing.join(','))
}
test('client bundle: ru/en покрывают все ключи, в ru нет китайского', () => {
  const s = readFileSync(clientPath, 'utf8')
  const { zh$1, dictionaries$1 } = vm.runInNewContext(
    'const zh$1 = ' + extractObjectSource(s, 'zh$1') + '; const dictionaries$1 = ' + extractObjectSource(s, 'dictionaries$1') + '; ({ zh$1, dictionaries$1 })',
    {},
  )
  const dictionaries = vm.runInNewContext('(' + extractObjectSource(s, 'dictionaries') + ')', {})
  keyParity('locales en', zh$1, dictionaries$1.en)
  keyParity('locales ru', dictionaries$1.en, dictionaries$1.ru)
  keyParity('manage en', dictionaries.zh, dictionaries.en)
  keyParity('manage ru', dictionaries.zh, dictionaries.ru)
  for (const [label, dict] of [['locales', dictionaries$1.ru], ['manage', dictionaries.ru]]) {
    for (const [key, value] of Object.entries(dict)) {
      assert.ok(!/[\u3400-\u9fff]/.test(value), label + '.' + key + ' содержит китайский')
    }
  }
})

test('client bundle: новая личность, вкладка «Очередь» и read-only API диспетчерской', () => {
  const s = readFileSync(clientPath, 'utf8')
  assert.match(s, /id: "@stratum\/spiral-dispatcher"/)
  assert.match(s, /"card\.title": "Диспетчерская"/)
  assert.match(s, /"panel\.title": "Диспетчерская"/)
  assert.match(s, /"panel\.tab\.manage": "Очередь и сессии"/)
  assert.match(s, /"panel\.tab\.dispatch": "Очередь"/)
  assert.match(s, /"panel\.tab\.sessions": "Сессии"/)
  assert.match(s, /"panel\.tab\.sessions": "Sessions"/)
  assert.doesNotMatch(s, /const TAB_DISPATCH/)
  assert.doesNotMatch(s, /key: TAB_DISPATCH,/)
  assert.match(s, /data-dispatcher-subtab/)
  assert.match(s, /role: "tab"/)
  assert.match(s, /translate\(t, "panel\.tab\.sessions"\)/)
  assert.match(s, /function DispatcherQueue\(/)
  assert.match(s, /const TAB_DEBTS = "dms-tab-debts"/)
  assert.match(s, /function DispatcherDebts\(/)
  assert.match(s, /data-spiral-dispatcher-debts/)
  assert.match(s, /data-spiral-dispatcher-debt/)
  assert.match(s, /"Что это: "/)
  assert.match(s, /"Подробности и что сделать: "/)
  assert.match(s, /"Долги"/)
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
  assert.match(s, /data-spiral-dispatcher-freshness/)
  assert.match(s, /data-spiral-dispatcher-stale/)
  assert.match(s, /MAX_BATCH_SELECTION = 100/)
  assert.match(s, /previewPurge/)
  assert.match(s, /dryRun: true/)
  assert.match(s, /confirm: true/)
  assert.match(s, /setVisibleLimit/)
  assert.match(s, /Показать ещё/)
  assert.match(s, /data-spiral-dispatcher-updated/)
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

test('host: session-catalog — серверные query/domain/workspace и пагинация', async () => {
  const home = mkdtempSync(join(tmpdir(), 'spiral-dispatcher-'))
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true, directDelete: false, columns: 3 }),
    dshHome: home,
    ctx: { get: () => undefined },
    registry: () => ({ archivedSessionIds: ['s2'] }),
    sessionQuery: () => ({
      listSessions: async () => [
        { header: { id: 's1', cwd: '/a', createdAt: 1000 } },
        { header: { id: 's2', cwd: '/b', createdAt: 2000 } },
        { header: { id: 's3', cwd: '/a', createdAt: 3000 } },
      ],
    }),
    tombstones: new Map(),
    tombstonesFile: join(home, 'tombstones.jsonl'),
    titles: undefined,
    log: () => {},
  }
  const all = await host.handleMethod('session-catalog', {}, runtime)
  assert.equal(all.total, 3)
  assert.equal(all.limit, 0)
  const q = await host.handleMethod('session-catalog', { query: 's2' }, runtime)
  assert.deepEqual(q.items.map((x) => x.sessionId), ['s2'])
  assert.equal(q.total, 1)
  const active = await host.handleMethod('session-catalog', { domain: 'active' }, runtime)
  assert.deepEqual(active.items.map((x) => x.sessionId), ['s1', 's3'])
  const page = await host.handleMethod('session-catalog', { workspace: '/a', offset: 1, limit: 1 }, runtime)
  assert.equal(page.total, 2)
  assert.deepEqual(page.items.map((x) => x.sessionId), ['s3'])
  assert.equal(page.offset, 1)
  assert.equal(page.limit, 1)
  await host.handleMethod('session-history-favorite-set', { sessionId: 's1', favorite: true }, runtime)
  const fav = await host.handleMethod('session-catalog', { favoritesOnly: true }, runtime)
  assert.deepEqual(fav.items.map((x) => x.sessionId), ['s1'])
  const capped = await host.handleMethod('session-catalog', { limit: 999 }, runtime)
  assert.equal(capped.limit, 500)
  const wsPrefix = await host.handleMethod('session-catalog', { query: 'workspace:/a' }, runtime)
  assert.deepEqual(wsPrefix.items.map((x) => x.sessionId), ['s1', 's3'])
  const badLimit = await host.handleMethod('session-catalog', { limit: 0 }, runtime)
  assert.equal(badLimit.ok, false)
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

test('host: purge только для архивных/закрытых, dry-run и подтверждение', async () => {
  const home = mkdtempSync(join(tmpdir(), 'disp-safety-'))
  const archived = new Set(['arch-1'])
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true }),
    dshHome: home,
    ctx: { get: () => undefined },
    registry: () => ({ archivedSessionIds: [...archived] }),
    sessionQuery: () => ({ listSessions: async () => [] }),
    tombstones: new Map(),
    titles: { invalidateAll() {} },
    log: () => {},
  }
  const preview = await host.handleMethod('session-history-purge', { sessionIds: ['active-1'], dryRun: true }, runtime)
  assert.equal(preview.ok, true)
  assert.equal(preview.dryRun, true)
  assert.equal(preview.eligibility ?? preview.eligible, 0)
  assert.match(preview.blockers[0].reason, /не в архиве/)
  const blocked = await host.handleMethod('session-history-purge', { sessionIds: ['active-1'], confirm: true }, runtime)
  assert.equal(blocked.ok, false)
  assert.match(blocked.error, /заблокировано/)
  const noConfirm = await host.handleMethod('session-history-purge', { sessionIds: ['arch-1'] }, runtime)
  assert.equal(noConfirm.ok, false)
  assert.match(noConfirm.error, /подтверждения/)
  const dryArch = await host.handleMethod('session-history-purge', { sessionIds: ['arch-1'], dryRun: true }, runtime)
  assert.equal(dryArch.ok, true)
  assert.equal(dryArch.blockers.length, 0)
  assert.equal(dryArch.eligible, 1)
  assert.ok(existsSync(join(home, 'storages', 'spiral-dispatcher-audit.jsonl')), 'аудит должен быть записан')
})

test('host: lease мутаций — одна запись одновременно, busy и освобождение', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let calls = 0
  const rename = async () => { calls += 1; if (calls === 1) await gate; return { title: 'T' } }
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true }),
    ctx: {
      get: (name) => (name === 'sessionController' ? { session: { rename } } : undefined),
      waterfall: { call: async () => [] },
    },
    titles: { invalidate() {} },
    mutationLease: undefined,
  }
  const first = host.handleMethod('session-rename', { sessionId: 's1', title: 'T' }, runtime)
  await new Promise((resolve) => setTimeout(resolve, 10))
  const second = await host.handleMethod('session-rename', { sessionId: 's2', title: 'T2' }, runtime)
  assert.equal(second.ok, false)
  assert.equal(second.code, 'busy')
  assert.equal(second.method, 'session-rename')
  release()
  assert.equal((await first).ok, true)
  const third = await host.handleMethod('session-rename', { sessionId: 's3', title: 'T3' }, runtime)
  assert.equal(third.ok, true)
  assert.equal(runtime.mutationLease, undefined)
})

test('host: rename не трогает активную сессию по session-activity', async () => {
  let called = false
  const runtime = {
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true }),
    ctx: {
      get: (name) => (name === 'sessionController' ? { session: { rename: async () => { called = true; return {} } } } : undefined),
      waterfall: Object.assign(async () => {}, { call: async () => [{ kind: 'run' }] }),
    },
    titles: { invalidate() {} },
    mutationLease: undefined,
  }
  const res = await host.handleMethod('session-rename', { sessionId: 's-active', title: 'x' }, runtime)
  assert.equal(res.ok, false)
  assert.equal(res.code, 'session-busy')
  assert.equal(called, false)
  assert.equal(runtime.mutationLease, undefined)
})


test('host: файловый fallback учёта запрещён при работающем DSH, разрешён offline', async () => {
  const home = mkdtempSync(join(tmpdir(), 'disp-acct-'))
  mkdirSync(join(home, 'storages'), { recursive: true })
  const base = { dshHome: home, sessionId: 's1', target: { id: 'w1', path: home }, header: { id: 's1', cwd: home }, registry: undefined }
  const denied = await host.transferAccounting({ ...base, allowFileFallback: false })
  assert.equal(denied.ok, false)
  assert.equal(denied.mode, 'host-unavailable')
  assert.match(denied.error, /DSH/)
  assert.equal(existsSync(join(home, 'storages', 'workspace.json')), false)
  const file = join(home, 'storages', 'workspace.json')
  writeFileSync(file, JSON.stringify({ tables: { workspaces: { w1: { sessionIds: [] } } } }))
  const allowed = await host.transferAccounting({ ...base, allowFileFallback: true })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.mode, 'file-fallback')
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).tables.workspaces.w1.sessionIds, ['s1'])
})

test('host: optimistic version настроек — expectedRevision защищает от перезаписи', async () => {
  let updates = 0
  const runtime = {
    config: () => ({ enabled: true }),
    settingsBridge: { revision: 1, bridge: { get: () => ({ enabled: true }), update: async () => { updates += 1 } } },
    mutationLease: undefined,
  }
  const conflict = await host.handleMethod('settings-mutate', { ns: 'manage-session', fields: { enabled: false }, expectedRevision: 0 }, runtime)
  assert.equal(conflict.ok, false)
  assert.equal(conflict.code, 'version-conflict')
  assert.equal(conflict.revision, 1)
  assert.equal(updates, 0)
  const ok = await host.handleMethod('settings-mutate', { ns: 'manage-session', fields: { enabled: false }, expectedRevision: 1 }, runtime)
  assert.equal(ok.ok, true)
  assert.equal(ok.revision, 2)
  assert.equal(updates, 1)
})

test('host: optimistic version rename/move — expectedRevision защищает от перезаписи', async () => {
  const home = mkdtempSync(join(tmpdir(), 'disp-rev-'))
  mkdirSync(join(home, 'storages'), { recursive: true })
  let renames = 0
  const runtime = {
    dshHome: home,
    config: () => ({ enabled: true, historyFiles: true, healthCheck: true }),
    ctx: {
      get: (name) => (name === 'sessionController' ? { session: { rename: async () => { renames += 1; return { title: 'T', seq: renames } } } } : undefined),
      waterfall: Object.assign(async () => {}, { call: async () => [] }),
    },
    titles: { invalidate() {} },
    mutationLease: undefined,
  }
  const first = await host.handleMethod('session-rename', { sessionId: 's1', title: 'T', expectedRevision: 0 }, runtime)
  assert.equal(first.ok, true)
  assert.equal(first.revision, 1)
  assert.equal(renames, 1)
  const stale = await host.handleMethod('session-rename', { sessionId: 's1', title: 'T2', expectedRevision: 0 }, runtime)
  assert.equal(stale.ok, false)
  assert.equal(stale.code, 'version-conflict')
  assert.equal(stale.revision, 1)
  assert.equal(renames, 1)
  const moveStale = await host.handleMethod('session-move-workspace', { sessionId: 's1', targetWorkspaceId: 'w1', expectedRevision: 0 }, runtime)
  assert.equal(moveStale.ok, false)
  assert.equal(moveStale.code, 'version-conflict')
  assert.equal(moveStale.revision, 1)
  const bad = await host.handleMethod('session-rename', { sessionId: 's1', title: 'T', expectedRevision: -1 }, runtime)
  assert.equal(bad.ok, false)
  const next = await host.handleMethod('session-rename', { sessionId: 's1', title: 'T3', expectedRevision: 1 }, runtime)
  assert.equal(next.ok, true)
  assert.equal(next.revision, 2)
  assert.equal(renames, 2)
  assert.equal(JSON.parse(readFileSync(join(home, 'storages', 'spiral-dispatcher-revision.json'), 'utf8')).revision, 2)
})

test('client bundle: optimistic version rename/move отправляет expectedRevision и помнит revision', () => {
  const s = readFileSync(clientPath, 'utf8')
  assert.match(s, /function callRevisionMutation/)
  assert.match(s, /expectedRevision: lastCatalogRevision/)
  assert.match(s, /callRevisionMutation\("session-rename"/)
  assert.ok((s.match(/callRevisionMutation\("session-move-batch"/g) || []).length >= 3, 'все move-вызовы через revision')
  assert.match(s, /rememberRevision\(await callHostAny\(method, body\)\)/)
})