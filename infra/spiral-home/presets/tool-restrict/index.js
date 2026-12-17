// Cordis-плагин для пресетов Spiral UI: узкий allow/deny инструментов агента.
// ВАЖНО: tools.restrict() в preset-scope не годится: ограничение лежит в
// preset-слое и при взгляде из дочернего agent-scope применяется ко всем
// унаследованным инструментам, включая собственные инструменты пресета (живой
// замер 17.12 с allow: [] оставил только edit/read). Поэтому плагин слушает
// agent/created и вешает restrict в agent.ctx: там restrictableNames — это
// глобальные и пресетные инструменты (имена из allow валидны), а собственные
// регистрации agent-scope остаются видны. Пустой конфиг без allow/deny — no-op.
// Список allow — явный список инструментов пресета + tool_search (17/20/20/28).
// tool_search добавляет глобальный @stratum/deferred-tools; если его в профиле
// нет, плагин сам убирает имя из allow (иначе restrict() упал бы unknown global
// tool). Глобально в профиль не ставится: restrict() без scope бросает ошибку.
export const name = 'stratum-tool-restrict'
export const inject = ['tools']

export function buildFilter(config = {}) {
  const hasAllow = Array.isArray(config.allow)
  const hasDeny = Array.isArray(config.deny)
  if (!hasAllow && !hasDeny) return undefined
  return {
    ...(hasAllow ? { allow: config.allow.map(String) } : {}),
    ...(hasDeny ? { deny: config.deny.map(String) } : {}),
  }
}

/** Убрать необязательный tool_search, если в профиле нет deferred-tools. */
export function effectiveFilter(tools, filter) {
  if (!filter.allow || !filter.allow.includes('tool_search')) return filter
  const hasSearch = typeof tools.get === 'function' && Boolean(tools.get('tool_search'))
  return hasSearch ? filter : { ...filter, allow: filter.allow.filter((name) => name !== 'tool_search') }
}

export function apply(ctx, config = {}) {
  const filter = buildFilter(config)
  if (!filter) return
  // Cordis владеет ограничением через agentCtx.effect: при остановке агента
  // ограничение снимается само; события 'dispose' в Cordis нет.
  ctx.on('agent/created', ({ agent }) => {
    const agentCtx = agent && agent.ctx
    if (!agentCtx || !agentCtx.tools) throw new Error('stratum-tool-restrict: у агента нет ctx.tools')
    const effective = effectiveFilter(agentCtx.tools, filter)
    agentCtx.effect(() => agentCtx.tools.restrict(effective), 'stratum-tool-restrict')
  })
}

export default { name, inject, apply }
