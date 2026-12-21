import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PRESETS = join(ROOT, 'presets')
const read = (name) => readFileSync(join(PRESETS, name), 'utf8')

const REQUIRED = {
  minimum: { file: 'minimum.patch.yml', mcp: false, name: 'Минимум' },
  admin: { file: 'admin.patch.yml', mcp: true, name: 'Админ' },
  mail: { file: 'mail.patch.yml', mcp: true, name: 'Почта-Календарь' },
  planner: { file: 'planner.patch.yml', mcp: true, name: 'Планер' },
  developer: { file: 'developer.patch.yml', mcp: false, name: 'Разработчик' },
}

test('preset files: id/name/order, no secrets, MCP clients only in admin/mail/planner', () => {
  for (const [id, expect] of Object.entries(REQUIRED)) {
    const text = read(expect.file)
    assert.match(text, new RegExp(`id: ${id}$`, 'm'), id)
    assert.match(text, new RegExp(`name: ${expect.name}$`, 'm'), id)
    assert.match(text, /@deepseek-ai\/dsh-agent-preset/)
    assert.equal(text.includes('@deepseek-ai/dsh-mcp-client'), expect.mcp, `${id} MCP client`)
    if (expect.mcp) {
      assert.match(text, /transport: streamable-http/)
      assert.match(text, /SPIRAL_MCP_GATEWAY_URL/)
      assert.match(text, /failOnStartupError: false/)
    }
    assert.ok(!/token|secret|password|Bearer\s+[A-Za-z0-9]/.test(text), `${id}: секрет в пресете`)
  }
})

test('developer has lazy skill config and no MCP; minimum has no skill plugins', () => {
  const developer = read('developer.patch.yml')
  assert.match(developer, /@deepseek-ai\/dsh-tool-skill/)
  assert.match(developer, /catalogDescriptionMaxLength: 100/)
  assert.match(developer, /@deepseek-ai\/dsh-tool-subagent/)
  const minimum = read('minimum.patch.yml')
  assert.ok(!minimum.includes('dsh-tool-skill'))
  assert.ok(!minimum.includes('dsh-mcp-client'))
})

test('every preset includes the local memory search tool and tool-restrict', () => {
  for (const [id, expect] of Object.entries(REQUIRED)) {
    const text = read(expect.file)
    assert.match(text, /- id: memory-local\n\s+name: '@stratum\/memory-local'/, `${id}: memory-local row`)
    assert.equal((text.match(/id: memory-local/g) || []).length, 1, `${id}: one memory-local row`)
  }
})

test('every preset restricts inherited global tools to its own explicit allow set', () => {
  const expected = {
    minimum: ['bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'create_goal', 'get_goal', 'update_goal', 'ask_user_question', 'todo_write', 'memory_search', 'tool_search'],
    admin: ['bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'create_goal', 'get_goal', 'update_goal', 'ask_user_question', 'todo_write', 'mcp__spiral_gateway__mcp_servers', 'mcp__spiral_gateway__mcp_tools', 'mcp__spiral_gateway__mcp_call', 'memory_search', 'tool_search'],
    mail: ['bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'create_goal', 'get_goal', 'update_goal', 'ask_user_question', 'todo_write', 'mcp__spiral_gateway__mcp_servers', 'mcp__spiral_gateway__mcp_tools', 'mcp__spiral_gateway__mcp_call', 'memory_search', 'tool_search'],
    planner: ['bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'create_goal', 'get_goal', 'update_goal', 'ask_user_question', 'todo_write', 'mcp__spiral_gateway__mcp_servers', 'mcp__spiral_gateway__mcp_tools', 'mcp__spiral_gateway__mcp_call', 'memory_search', 'tool_search'],
    developer: ['bash', 'edit', 'read', 'read_image', 'write', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'skill', 'create_goal', 'get_goal', 'update_goal', 'exit_plan_mode', 'list_agents', 'send_message', 'wait_agent', 'list_subagent_models', 'subagent', 'subagent_fork', 'workflow', 'ask_user_question', 'todo_write', 'web_fetch', 'web_search', 'memory_search', 'tool_search'],
  }
  for (const [id, expect] of Object.entries(REQUIRED)) {
    const text = read(expect.file)
    assert.match(text, /id: tool-restrict/, `${id}: tool-restrict row`)
    assert.match(text, /presets\/tool-restrict\/index\.js/, `${id}: tool-restrict path`)
    const block = text.split('id: tool-restrict')[1] || ''
    assert.doesNotMatch(block, /allow:\s*\[\]/, `${id}: пустой allow скрывает и инструменты пресета`)
    const names = [...block.matchAll(/^\s+- (\S+)$/gm)].map((m) => m[1])
    assert.deepEqual([...new Set(names)].sort(), [...expected[id]].sort(), `${id}: allow = точный набор инструментов пресета`)
  }
})

test('catalog.json matches preset files and prices are positive', () => {
  const catalog = JSON.parse(read('catalog.json'))
  assert.equal(catalog.schema, 1)
  assert.deepEqual(catalog.presets.map((row) => row.id).sort(), Object.keys(REQUIRED).sort())
  for (const row of catalog.presets) {
    const expect = REQUIRED[row.id]
    assert.equal(row.file, expect.file)
    assert.equal(row.mcp, expect.mcp)
    assert.ok(row.tokens > 0, `${row.id}: цена`)
    assert.ok(row.tools > 0, `${row.id}: инструменты`)
    assert.equal(read(row.file).includes('dsh-mcp-client'), row.mcp)
  }
  const files = readdirSync(PRESETS).filter((name) => name.endsWith('.patch.yml')).sort()
  assert.deepEqual(files, Object.values(REQUIRED).map((row) => row.file).sort())
})
