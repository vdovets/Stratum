import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, isFlashAgent, pickTools, isFlash, buildToolSearchDefinition, DEFAULT_HOT, TOOL_SEARCH } from '../index.js'

const flashAgent = () => ({ model: { current: () => ({ provider: 'deepseek-official', model: 'deepseek-flash' }) } })
const proAgent = () => ({ model: { current: () => ({ provider: 'deepseek-official', model: 'deepseek-v4-pro' }) } })
const defs = () => [
  { name: 'bash', description: 'shell' },
  { name: 'schedule_create', description: 'create a schedule' },
  { name: 'schedule_edit', description: 'edit a schedule' },
  { name: 'browser_open', description: 'open a browser page' },
]

test('isFlashAgent: reads agent model selection', () => {
  assert.equal(isFlashAgent(flashAgent()), true)
  assert.equal(isFlashAgent(proAgent()), false)
})

test('isFlash: only DeepSeek Flash selection', () => {
  assert.equal(isFlash({ provider: 'deepseek-official', model: 'deepseek-flash' }), true)
  assert.equal(isFlash({ provider: 'deepseek-official', model: 'deepseek-v4-pro' }), false)
  assert.equal(isFlash({ provider: 'openrouter', model: 'deepseek-flash' }), false)
})

test('pickTools: searches name and description, respects hot and limit', () => {
  assert.deepEqual(pickTools(defs(), 'расписание', { hot: ['bash'] }), [])
  const found = pickTools(defs(), 'schedule', { hot: ['bash'], limit: 1 })
  assert.equal(found.length, 1)
  assert.match(found[0].name, /^schedule_/)
  const browser = pickTools(defs(), 'browser page', { hot: ['bash'] })
  assert.equal(browser[0].name, 'browser_open')
})

test('buildToolSearchDefinition: schema and render produce readable result', () => {
  const d = buildToolSearchDefinition()
  assert.equal(d.name, TOOL_SEARCH)
  const text = d.output.render({ query: 'x' }, { query: 'x', tools: [{ name: 'schedule_create', description: 'desc' }] })[0].text
  assert.match(text, /schedule_create/)
})

test('apply: flash gets hot+tools_search only, then activates searched tool', async () => {
  const original = function definitions() { return [...defs(), { name: TOOL_SEARCH, description: 'search' }] }
  const registered = []
  let unregistered = 0
  const tools = { definitions: original, register: (d, opts) => { registered.push({ d, opts }); return () => { unregistered += 1 } } }
  let dispose
  const ctx = { tools, effect: (fn) => { dispose = fn() }, logger: null }
  apply(ctx, { hot: ['bash'] })
  const agent = flashAgent()
  assert.notEqual(tools.definitions, original)
  const before = tools.definitions(agent)
  assert.deepEqual(before.map((d) => d.name).sort(), ['bash', TOOL_SEARCH].sort())
  assert.equal(registered.length, 1)
  assert.equal(registered[0].opts.when({ modelSelection: { provider: 'deepseek-official', model: 'deepseek-flash' } }), true)
  const search = registered[0].d
  await search.execute({ query: 'schedule', limit: 2 }, { agent, signal: new AbortController().signal, toolSet: { view: () => new Map(defs().map((d) => [d.name, d])) } })
  const after = tools.definitions(agent)
  assert.equal(after.some((d) => d.name.startsWith('schedule_')), true)
  dispose()
  assert.equal(tools.definitions, original)
  assert.equal(unregistered, 1)
})

test('apply: non-flash agent keeps full definitions', () => {
  const original = () => defs()
  const tools = { definitions: original, register: () => () => {} }
  let dispose
  apply({ tools, effect: (fn) => { dispose = fn() }, logger: null }, { hot: ['bash'] })
  assert.equal(tools.definitions(proAgent()).length, 4)
  dispose()
})
