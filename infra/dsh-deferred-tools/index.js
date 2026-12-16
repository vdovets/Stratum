/**
 * Deferred loading for core tools (candidate plugin/tweak).
 * Wraps ToolsService.definitions so non-hot tools carry deferLoading: true;
 * execution is untouched and the wrapper is restored on dispose.
 * Intended for DeepSeek Flash (toolUpdate: addition-only); rollback = remove plugin/row.
 */
export const name = 'stratum-deferred-tools'
export const inject = ['tools']

export const DEFAULT_HOT = [
  'bash', 'read', 'write', 'edit', 'workflow', 'subagent', 'subagent_fork',
  'ask_user_question', 'todo_write', 'create_goal', 'get_goal', 'update_goal',
]

export function markDeferred(definitions, hot = DEFAULT_HOT) {
  const keep = new Set(hot)
  return definitions.map((d) => (keep.has(d.name) || d.deferLoading === true ? d : { ...d, deferLoading: true }))
}

export function apply(ctx, config = {}) {
  const hot = Array.isArray(config.hot) && config.hot.length ? config.hot.map(String) : DEFAULT_HOT
  const tools = ctx.tools
  if (!tools || typeof tools.definitions !== 'function') return
  const original = tools.definitions
  const wrapped = function definitions(scope, toolSet) {
    return markDeferred(original.call(this, scope, toolSet), hot)
  }
  tools.definitions = wrapped
  ctx.effect?.(() => () => {
    if (tools.definitions === wrapped) tools.definitions = original
  })
  ctx.logger?.info?.(`@stratum/deferred-tools: deferLoading для всех, кроме ${hot.length} горячих`)
}
