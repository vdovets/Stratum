/**
 * @file test/slot.test.mjs
 * @role Клиент-половина «Реестра»: слот шапки сессии, свой id, порядок после тегов,
 *       одна регистрация. Id нельзя занимать чужой: в list-слоте повторный id
 *       заменяет встроенную ячейку, а не добавляет рядом.
 * @uses client.js (клиентская половина бандла)
 * @run node --test infra/dsh-registry/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const SLOT = 'conversation.session.header.actions'
const OWN_ID = 'stratum-registry'
const BUNDLE_ID = '@stratum/registry'
/** Id и порядки, которые занимают встроенные пакеты DSH и наши окна (теги — 30). */
const SHIPPED = {
  'agent-preset': -10,
  'subagent-catalog': 10,
  'job-list': 20,
  'agent-terminals': 0,
  'stratum-tags': 30,
  'stratum-reconnect': 40,
}

let loadSeq = 0

async function loadPlugin() {
  const loads = []
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) } }
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1, 'плагин должен объявить себя один раз')
  const registrations = []
  const ctx = {
    slots: {
      inject(name, register) {
        assert.equal(name, SLOT)
        register()
      },
      register(options, Component) {
        registrations.push({ options, Component })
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
  const definition = loads[0]
  assert.equal(definition.id, BUNDLE_ID)
  const plugin = definition.factory((name) => {
    if (name === 'react') return fakeReact
    if (name === 'react-dom') return { createPortal: (node) => node }
    return {}
  })
  plugin.apply(ctx)
  return registrations
}

test('регистрирует ровно одну ячейку в слоте шапки сессии', async () => {
  const regs = await loadPlugin()
  assert.equal(regs.length, 1)
  const { options, Component } = regs[0]
  assert.equal(options.name, SLOT)
  assert.equal(options.id, OWN_ID)
  assert.equal(typeof Component, 'function')
})

test('id свой и порядок не совпадает с встроенными и с тегами', async () => {
  const regs = await loadPlugin()
  const { options } = regs[0]
  assert.equal(SHIPPED[options.id], undefined, 'id не должен занимать чужую ячейку')
  assert.equal(typeof options.order, 'number')
  assert.ok(!Object.values(SHIPPED).includes(options.order), 'порядок уникален среди известных')
  assert.ok(options.order > SHIPPED['subagent-catalog'], 'после встроенных')
})

test('ячейка подписана «Реестр» и умеет передать sessionId', async () => {
  const regs = await loadPlugin()
  const { options } = regs[0]
  assert.equal(options.label, 'Реестр')
  assert.deepEqual(options.inject('session-1'), { sessionId: 'session-1' })
})
