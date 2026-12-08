/**
 * @file test/slot.test.mjs
 * @role Клиент-половина «Тегов»: слот шапки сессии, свой id, порядок и одна
 *       регистрация. Id нельзя занимать чужой: в list-слоте повторный id
 *       заменяет встроенную ячейку, а не добавляет рядом.
 * @uses client.js (клиентская половина бандла)
 * @run node --test infra/dsh-tags/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const SLOT = 'conversation.session.header.actions'
const OWN_ID = 'stratum-tags'
/** Id и порядки, которые занимают встроенные пакеты DSH (по их client.js). */
const SHIPPED = {
  'agent-preset': -10,
  'subagent-catalog': 10,
  'job-list': 20,
  'agent-terminals': 0,
}
const SHIPPED_IDS = Object.keys(SHIPPED)

let loadSeq = 0

async function loadPlugin() {
  const loads = []
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) } }
  // Уникальный query — иначе ESM-кеш вернёт уже выполненный модуль и load не вызовется.
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1, 'плагин должен объявить себя один раз')
  const registrations = []
  const injected = []
  const ctx = {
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
    useState: () => [undefined, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: () => ({ current: null }),
  }
  const plugin = loads[0].factory((id) => {
    if (id === 'react') return fakeReact
    if (id === 'react-dom') return { createPortal: (node) => node }
    throw new Error('неожиданный require: ' + id)
  })
  plugin.apply(ctx)
  return { definition: loads[0], registrations, injected, plugin }
}

test('окно тегов занимает слот шапки сессии', async () => {
  const { definition, registrations, injected } = await loadPlugin()
  assert.equal(definition.id, '@stratum/tags')
  assert.ok(injected.includes(SLOT), 'слот ' + SLOT + ' должен быть запрошен через inject')
  assert.ok(registrations.some((options) => options.name === SLOT), 'нет регистрации в ' + SLOT)
})

test('id свой и не крадёт чужую ячейку; порядок — число', async () => {
  const { registrations } = await loadPlugin()
  const options = registrations.find((item) => item.name === SLOT)
  assert.ok(options, 'нет регистрации в ' + SLOT)
  assert.equal(options.id, OWN_ID)
  assert.ok(!SHIPPED_IDS.includes(options.id), 'id занят встроенным пакетом: ' + options.id)
  assert.equal(typeof options.order, 'number', 'order обязан быть числом')
  assert.ok(Number.isFinite(options.order))
  // «После встроенных» — не на словах: порядок больше самого правого (job-list, 20).
  assert.ok(options.order > SHIPPED['job-list'], 'order ' + options.order + ' должен быть после job-list')
})

test('каждая регистрация уникальна по паре слот+id', async () => {
  const { registrations } = await loadPlugin()
  const seen = new Set()
  for (const options of registrations) {
    const key = options.name + '|' + String(options.id ?? '')
    assert.ok(!seen.has(key), 'повторная регистрация ' + key)
    seen.add(key)
  }
})

test('слот получает sessionId — панель знает, чью сессию править', async () => {
  const { registrations } = await loadPlugin()
  const options = registrations.find((item) => item.name === SLOT)
  assert.equal(typeof options.inject, 'function', 'нужен inject: sessionId')
  assert.deepEqual(options.inject('session-42'), { sessionId: 'session-42' })
})

test('плагин объявляет только свой слот и не требует чужих сервисов', async () => {
  const { plugin } = await loadPlugin()
  assert.deepEqual(plugin.inject, ['slots'])
})
