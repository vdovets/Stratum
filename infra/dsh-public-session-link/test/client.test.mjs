import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const clientSource = readFileSync(path.join(dir, '..', 'client.js'), 'utf8')

function loadClient() {
  let spec
  globalThis.window = { __ModuleLoader__: { load(s) { spec = s } } }
  // eslint-disable-next-line no-new-func
  new Function(clientSource)()
  assert.ok(spec, 'module loader spec expected')
  const ReactStub = {
    createElement() { return null },
    useState() { return [false, () => {}] },
    useEffect() {},
    useRef() { return { current: null } },
  }
  const module = spec.factory((id) => {
    if (id === 'react') return ReactStub
    if (id === 'react-dom') return { createPortal() { return null } }
    throw new Error('unexpected require: ' + id)
  })
  return { spec, module }
}

test('client registers its module id and exports slots/locale injection', () => {
  const { spec, module } = loadClient()
  assert.equal(spec.id, '@stratum/public-session-link')
  assert.deepEqual(module.inject, ['slots', 'locale'])
})

test('apply registers locale dictionaries and the header action slot', () => {
  const { module } = loadClient()
  const calls = { locale: [], slots: [] }
  const ctx = {
    effect(fn) { return fn() },
    locale: {
      register(ns, dicts) { calls.locale.push({ ns, dicts }); return () => {} },
      bind() { return (key) => key },
    },
    slots: {
      inject(slot, fn) { return fn() },
      register(options, component) { calls.slots.push({ options, component }); return () => {} },
    },
  }
  module.apply(ctx)
  assert.equal(calls.locale.length, 1)
  assert.equal(calls.locale[0].ns, 'stratum.publicSessionLink')
  assert.equal(calls.locale[0].dicts.ru.trigger, 'Публичная ссылка')
  assert.equal(calls.locale[0].dicts.en.trigger, 'Public link')
  assert.equal(calls.slots.length, 1)
  const { options } = calls.slots[0]
  assert.equal(options.name, 'conversation.session.header.actions')
  assert.equal(options.id, 'stratum-public-link')
  assert.equal(typeof options.inject, 'function')
  assert.deepEqual(options.inject('session-abc-123'), { sessionId: 'session-abc-123' })
})

test('client styles use only theme tokens (no literal hex colors)', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(clientSource), false)
})

test('panel uses opaque surface tokens and no undefined background tokens', () => {
  assert.match(clientSource, /var\(--dsw-alias-bg-base\)/)
  assert.match(clientSource, /var\(--dsw-alias-bg-layer-1\)/)
  assert.match(clientSource, /var\(--dsw-alias-button-primary-fill\)/)
  assert.match(clientSource, /var\(--dsw-alias-label-primary-foreground\)/)
  assert.doesNotMatch(clientSource, /--dsw-alias-bg-primary|--dsw-alias-bg-secondary|--dsw-alias-interactive-bg-active/)
})
