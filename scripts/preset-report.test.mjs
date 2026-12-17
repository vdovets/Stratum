import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePresetFile, pluginTools, judgeVisible } from './preset-report.mjs'

test('developer interrupt:false скрывает interrupt_agent из набора плагина', () => {
  const parsed = parsePresetFile('developer.patch.yml')
  const ctrl = parsed.entries.find((entry) => entry.id === 'tool-subagent-control')
  assert.ok(ctrl, 'tool-subagent-control в developer')
  assert.equal(ctrl.interrupt, false)
  const catalog = new Map([['@deepseek-ai/dsh-tool-subagent-control', [
    { name: 'interrupt_agent' }, { name: 'list_agents' }, { name: 'send_message' }, { name: 'wait_agent' },
  ]]])
  assert.deepEqual(pluginTools(ctrl, catalog).map((tool) => tool.name), ['list_agents', 'send_message', 'wait_agent'])
})

const MIN_EXPECTED = new Set([
  'bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list',
  'job_output', 'create_goal', 'get_goal', 'update_goal', 'ask_user_question', 'todo_write',
  'memory_search', 'tool_search',
])
const MIN_HOT = ['ask_user_question', 'bash', 'create_goal', 'edit', 'get_goal', 'read', 'todo_write', 'tool_search', 'update_goal', 'write']

test('probe Flash: hot-list + tool_search сходится; пропажа горячего — расхождение', () => {
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: MIN_HOT, model: 'deepseek-flash' }).ok, true)
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: MIN_HOT.filter((name) => name !== 'tool_search'), model: 'deepseek-flash' }).ok, false)
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: MIN_HOT.filter((name) => name !== 'bash'), model: 'deepseek-flash' }).ok, false)
})

test('probe не-Flash: полный allow минус read_image — ок; пропавший/лишний — нет', () => {
  const full = [...MIN_EXPECTED].filter((name) => name !== 'read_image' && name !== 'tool_search')
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: full, model: 'deepseek-v4-pro' }).ok, true)
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: full.filter((name) => name !== 'bash'), model: 'deepseek-v4-pro' }).ok, false)
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: [...full, 'extra_tool'], model: 'deepseek-v4-pro' }).ok, false)
})

test('probe: имя модели deepseek-flash у чужого провайдера — не Flash-ветка', () => {
  const full = [...MIN_EXPECTED].filter((name) => name !== 'read_image' && name !== 'tool_search')
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: full, model: 'deepseek-flash', provider: 'other' }).ok, true)
  assert.equal(judgeVisible({ expected: MIN_EXPECTED, names: MIN_HOT, model: 'deepseek-flash', provider: 'other' }).ok, false)
})
