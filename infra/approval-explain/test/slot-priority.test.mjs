/**
 * @file test/slot-priority.test.mjs
 * @role Защита от конфликта single-слота `conversation.approval.detail`: разбор
 *       подтверждения обязан регистрироваться с приоритетом НИЖЕ встроенного,
 *       иначе boot веба падает с «single slot … already has a registration at
 *       priority 0» (инцидент 2026-12-05, docs/incidents.md).
 * @uses client.js (клиентская половина бандла)
 * @run node --test infra/approval-explain/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

/** Слот деталей подтверждения; встроенный `@deepseek-ai/dsh-client-ui-chat` занимает его без priority. */
const SLOT = 'conversation.approval.detail'
/** `register()` считает приоритет как `options.priority ?? 0`, поэтому встроенный всегда 0. */
const SHIPPED_PRIORITY = 0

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
  }
  const plugin = loads[0].factory((id) => {
    if (id === 'react') return fakeReact
    throw new Error('неожиданный require: ' + id)
  })
  plugin.apply(ctx)
  return { definition: loads[0], registrations, injected }
}

test('разбор подтверждения занимает слот деталей одобрения', async () => {
  const { definition, registrations, injected } = await loadPlugin()
  assert.equal(definition.id, '@stratum/approval-explain')
  assert.ok(injected.includes(SLOT), 'слот ' + SLOT + ' должен быть запрошен через inject')
  assert.ok(registrations.some((options) => options.name === SLOT), 'нет регистрации в ' + SLOT)
})

test('приоритет ниже встроенного — иначе веб не загрузится', async () => {
  const { registrations } = await loadPlugin()
  const options = registrations.find((item) => item.name === SLOT)
  assert.ok(options, 'нет регистрации в ' + SLOT)
  assert.equal(typeof options.priority, 'number', 'priority обязан быть числом: без него он равен 0 и конфликтует со встроенным')
  assert.ok(
    options.priority < SHIPPED_PRIORITY,
    'priority ' + options.priority + ' должен быть меньше ' + SHIPPED_PRIORITY + ' (меньший приоритет заменяет встроенный)',
  )
  assert.equal(options.id, 'approval-explain', 'id регистрации должен совпадать с именем плагина')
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
