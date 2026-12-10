/**
 * @file test/slot.test.mjs
 * @role Клиент-половина `@stratum/reconnect`: место в шапке сессии, свой id,
 *   порядок, одна регистрация и подписка сторожа на `connection`.
 * @exports —
 * @uses node:test, node:assert/strict, ../client.js
 * @invariants
 * - id свой: в list-слоте повторный id заменяет чужую ячейку, а не встаёт рядом.
 * - Порядок — число и после встроенных (`job-list` 20) и «Тегов» (30).
 * - apply() подписывается на состояние и снимает таймер при dispose.
 */
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

const SLOT = 'conversation.session.header.actions'
const OWN_ID = 'stratum-reconnect'
/** Id и порядки встроенных пакетов DSH и наших соседей в этом слоте.
 *  Неполная карта — это дыра в тесте, а не мелочь: ячейка без `order`
 *  встаёт по умолчанию (0), и новый сосед может перекрыть нашу. */
const SHIPPED = {
  'agent-preset': -10,
  'agent-terminals': 0,
  'subagent-catalog': 10,
  'job-list': 20,
  'control-dispatcher': 30,
  'stratum-tags': 30,
}

let loadSeq = 0
/** Таймеры сторожа живут до dispose: иначе `node --test` не завершится. */
const pending = []
afterEach(() => {
  for (const dispose of pending.splice(0)) dispose()
})

/** Фейковый браузер: событийные цели, документ, соединение. */
function fakeBrowser() {
  const handlers = new Map()
  const target = {
    addEventListener(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      handlers.get(type)?.delete(fn)
    },
    count(type) {
      return handlers.get(type)?.size || 0
    },
  }
  return target
}

async function loadPlugin() {
  const loads = []
  const doc = fakeBrowser()
  doc.hidden = false
  const win = fakeBrowser()
  win.navigator = { onLine: true }
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) }, ...win }
  globalThis.document = doc
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1, 'плагин должен объявить себя один раз')

  const registrations = []
  const injected = []
  const disposers = []
  pending.push(() => { for (const dispose of disposers) dispose() })
  let stateSubscriptions = 0
  const connection = {
    state: {
      getSnapshot: () => undefined,
      subscribe: () => {
        stateSubscriptions += 1
        return () => {}
      },
    },
    reconnect: () => {},
  }
  const ctx = {
    get: (name) => (name === 'connection' ? connection : undefined),
    effect: (fn) => { disposers.push(fn()) },
    slots: {
      inject(name, register) {
        injected.push(name)
        register()
      },
      register(options) {
        registrations.push(options)
        return () => {}
      },
    },
  }
  const fakeReact = {
    createElement: () => null,
    useState: () => [0, () => {}],
    useEffect: () => {},
  }
  const plugin = loads[0].factory((id) => {
    if (id === 'react') return fakeReact
    throw new Error('неожиданный require: ' + id)
  })
  plugin.apply(ctx)
  return { definition: loads[0], registrations, injected, plugin, disposers, stateSubscriptions, doc, win }
}

test('чип связи занимает слот шапки сессии', async () => {
  const { definition, registrations, injected } = await loadPlugin()
  assert.equal(definition.id, '@stratum/reconnect')
  assert.ok(injected.includes(SLOT), 'слот ' + SLOT + ' должен быть запрошен через inject')
  assert.ok(registrations.some((options) => options.name === SLOT), 'нет регистрации в ' + SLOT)
})

test('id свой и не крадёт чужую ячейку; порядок — после встроенных и «Тегов»', async () => {
  const { registrations } = await loadPlugin()
  const options = registrations.find((item) => item.name === SLOT)
  assert.ok(options)
  assert.equal(options.id, OWN_ID)
  assert.equal(Object.keys(SHIPPED).includes(options.id), false, 'id занят: ' + options.id)
  assert.equal(typeof options.order, 'number')
  assert.ok(options.order > SHIPPED['job-list'], 'order должен быть после job-list')
  assert.ok(options.order > SHIPPED['stratum-tags'], 'order должен быть после «Тегов»')
  // Ячейка без `order` встаёт по умолчанию (0), поэтому карта задаёт потолок слота.
  assert.ok(options.order > Math.max(...Object.values(SHIPPED)), 'order должен быть после всех известных соседей')
})

test('каждая регистрация уникальна по паре слот+id', async () => {
  const { registrations } = await loadPlugin()
  const seen = new Set()
  for (const options of registrations) {
    const key = options.name + '|' + String(options.id ?? '')
    assert.equal(seen.has(key), false, 'повторная регистрация ' + key)
    seen.add(key)
  }
})

test('компоненту отдан источник состояния через hooks', async () => {
  const { registrations } = await loadPlugin()
  const options = registrations.find((item) => item.name === SLOT)
  assert.equal(typeof options.inject, 'function', 'нужен inject: снимок состояния')
  const injected = options.inject('session-42')
  assert.ok(injected.hooks, 'снимок передаётся через hooks, а не global')
  const source = injected.hooks.status
  assert.equal(typeof source.getSnapshot, 'function')
  assert.equal(typeof source.subscribe, 'function')
  // Стор не шумит до первого исхода состояния: снимок «тишина».
  assert.deepEqual(source.getSnapshot(), { phase: 'quiet', since: null })
})

test('apply подписывается на соединение и умеет отписаться', async () => {
  const { plugin, stateSubscriptions, disposers, doc, win } = await loadPlugin()
  // `sessions` нужен сторожу, чтобы переоткрывать мёртвый журнал (Session.resync())
  assert.deepEqual(plugin.inject, ['slots', 'connection', 'sessions'])
  assert.equal(stateSubscriptions, 1, 'сторож должен слушать состояние соединения')
  assert.equal(doc.count('visibilitychange'), 1)
  assert.equal(win.count('pageshow'), 1)
  assert.equal(disposers.length, 1, 'сторож должен быть disposer-ом контекста')
  // dispose снимает слушателей: плагин не оставляет за собой событий.
  disposers[0]()
  assert.equal(doc.count('visibilitychange'), 0)
  assert.equal(win.count('pageshow'), 0)
})
