/**
 * Deferred loading for core tools on DeepSeek Flash (0.2.0).
 * - non-hot tools are hidden from the model-facing schema until found by tool_search;
 * - tool_search returns names/descriptions and activates them for the next step, so
 *   the agent loop emits tool-addition (Flash supports addition-only updates);
 * - other providers/models keep the complete schema untouched;
 * - dispose restores tools.definitions and unregisters tool_search.
 */
export const name = 'stratum-deferred-tools'
export const inject = ['tools']
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const VERSION = '0.3.1'
export const TOOL_SEARCH = 'tool_search'

export const DEFAULT_TWEAKS = {
  deferSkill: true, deferSubagentFork: true, deferSubagent: false, deferWorkflow: false,
}
const DEFER_KEYS = {
  deferSkill: 'skill', deferSubagentFork: 'subagent_fork', deferSubagent: 'subagent', deferWorkflow: 'workflow',
}

export function readTweaks(root = process.cwd()) {
  const out = { ...DEFAULT_TWEAKS }
  try {
    const j = JSON.parse(readFileSync(join(root, 'var', 'token-tweaks.json'), 'utf8'))
    for (const key of Object.keys(DEFAULT_TWEAKS)) if (typeof j[key] === 'boolean') out[key] = j[key]
  } catch { /* defaults */ }
  return out
}

export function effectiveHot(hot, tweaks = DEFAULT_TWEAKS) {
  const deferred = new Set(Object.entries(DEFER_KEYS).filter(([key]) => tweaks[key] === true).map(([, name]) => name))
  return hot.filter((name) => !deferred.has(name))
}

export const DEFAULT_HOT = [
  'bash', 'read', 'write', 'edit', 'workflow', 'subagent', 'subagent_fork',
  'ask_user_question', 'todo_write', 'create_goal', 'get_goal', 'update_goal', 'skill',
]

export function isFlash(selection, config = {}) {
  if (!selection) return false
  const provider = String(config.provider || 'deepseek-official')
  const model = String(config.model || 'deepseek-flash')
  return selection.provider === provider && selection.model === model
}

export function isFlashAgent(agent, config = {}) {
  try {
    return isFlash(agent && agent.model && typeof agent.model.current === 'function' ? agent.model.current() : undefined, config)
  } catch { return false }
}

function scoreTool(def, terms) {
  const name = String(def.name || '').toLowerCase()
  const desc = String(def.description || '').toLowerCase()
  let score = 0
  for (const term of terms) {
    if (name === term) score += 100
    else if (name.includes(term)) score += 30
    if (desc.includes(term)) score += 5
  }
  return score
}

export function pickTools(definitions, query, { hot = DEFAULT_HOT, limit = 8 } = {}) {
  const keep = new Set(hot)
  const terms = String(query || '').toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((t) => t.length > 1)
  const candidates = definitions.filter((d) => !keep.has(d.name) && d.name !== TOOL_SEARCH)
  if (!terms.length) return []
  return candidates
    .map((d) => ({ d, score: scoreTool(d, terms) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name))
    .slice(0, limit)
    .map((x) => x.d)
}

export function buildToolSearchDefinition({ hot = DEFAULT_HOT, limit = 8 } = {}) {
  return {
    name: TOOL_SEARCH,
    description: 'Find and load deferred tools by name or keywords. Call this first when you need a tool that is not in the current tool list; the found tools are added to the next step.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Tool name or keywords (e.g. schedule, browser, skill).' },
        limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum number of tools to return (default 8).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          tools: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                description: { type: 'string' },
              },
              required: ['name', 'description'],
              additionalProperties: false,
            },
          },
        },
        required: ['query', 'tools'],
        additionalProperties: false,
      },
      render(_args, value) {
        const tools = Array.isArray(value?.tools) ? value.tools : []
        const lines = tools.map((t) => `- ${t.name}: ${String(t.description || '').slice(0, 240)}`)
        return [{ type: 'text', text: `Found ${tools.length} tool(s); their schemas will be available in the next step. Call the needed one by name.\n${lines.join('\n')}` }]
      },
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const query = String(args && args.query !== undefined ? args.query : '')
      const lim = Number.isInteger(args && args.limit) ? Math.min(20, Math.max(1, args.limit)) : limit
      if (!exec || !exec.agent) throw new Error('tool_search requires an Agent-backed session')
      const all = exec.toolSet && typeof exec.toolSet.view === 'function'
        ? [...exec.toolSet.view(exec.agent).values()]
        : []
      const found = pickTools(all.length ? all : (exec.agent.__deferredAll || []), query, { hot: exec.agent.__deferredHot || hot, limit: lim })
      // Store the selected names on the agent-scoped state in apply(); this fallback set is filled there.
      const state = exec.agent.__deferredActivated
      if (state && typeof state.add === 'function') for (const d of found) state.add(d.name)
      return { query, tools: found.map((d) => ({ name: d.name, description: String(d.description || '').slice(0, 500) })) }
    },
  }
}

export function apply(ctx, config = {}) {
  const tools = ctx.tools
  if (!tools || typeof tools.definitions !== 'function' || typeof tools.register !== 'function') return
  const hot = Array.isArray(config.hot) && config.hot.length ? config.hot.map(String) : DEFAULT_HOT
  const root = String(config.root || process.cwd())
  const limit = Number.isInteger(config.limit) ? Math.min(20, Math.max(1, config.limit)) : 8
  const activated = new WeakMap()
  const tweaksByAgent = new WeakMap()
  const tweaksFor = (agent) => {
    if (!agent) return readTweaks(root)
    if (!tweaksByAgent.has(agent)) tweaksByAgent.set(agent, readTweaks(root))
    return tweaksByAgent.get(agent)
  }
  const original = tools.definitions
  let disposed = false
  const wrapped = function definitions(scope, toolSet) {
    const defs = original.call(this, scope, toolSet)
    if (disposed) return defs
    if (!isFlashAgent(scope, config)) return defs
    const keep = new Set(effectiveHot(hot, tweaksFor(scope)))
    keep.add(TOOL_SEARCH)
    const active = scope && activated.get(scope)
    return defs.filter((d) => keep.has(d.name) || (active && active.has(d.name)))
  }
  tools.definitions = wrapped
  const search = buildToolSearchDefinition({ hot, limit })
  const originalExecute = search.execute
  search.execute = async function execute(args, exec) {
    if (exec && exec.agent) {
      let set = activated.get(exec.agent)
      if (!set) { set = new Set(); activated.set(exec.agent, set) }
      exec.agent.__deferredActivated = set
      exec.agent.__deferredAll = original.call(tools, exec.agent, exec.toolSet)
      exec.agent.__deferredHot = effectiveHot(hot, tweaksFor(exec.agent))
      try { return await originalExecute(args, exec) } finally { delete exec.agent.__deferredAll }
    }
    return originalExecute(args, exec)
  }
  const unregister = tools.register(search, {
    when: ({ modelSelection }) => isFlash(modelSelection, config),
  })
  ctx.effect?.(() => () => {
    disposed = true
    if (tools.definitions === wrapped) tools.definitions = original
    if (typeof unregister === 'function') unregister()
  })
  ctx.logger?.info?.(`@stratum/deferred-tools ${VERSION}: deferLoading для Flash, горячих ${hot.length}, tool_search включён`)
}
