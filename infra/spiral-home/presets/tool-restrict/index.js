// Cordis-плагин для пресетов Spiral UI: узкий allow/deny инструментов агента.
// ВАЖНО: tools.restrict() в preset-scope не годится: ограничение лежит в
// preset-слое и при взгляде из дочернего agent-scope применяется ко всем
// унаследованным инструментам, включая собственные инструменты пресета (живой
// замер 17.12 с allow: [] оставил только edit/read). Поэтому плагин слушает
// agent/created и вешает restrict в agent.ctx: там restrictableNames — это
// глобальные и пресетные инструменты (имена из allow валидны), а собственные
// регистрации agent-scope остаются видны. Пустой конфиг без allow/deny — no-op.
// Список allow — явный список инструментов пресета (16/19/19/28). Глобально в
// профиль не ставится: tools.restrict() без scope бросает ошибку.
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

export function apply(ctx, config = {}) {
  const filter = buildFilter(config)
  if (!filter) return
  // Cordis владеет ограничением через agentCtx.effect: при остановке агента
  // ограничение снимается само; события 'dispose' в Cordis нет.
  ctx.on('agent/created', ({ agent }) => {
    const agentCtx = agent && agent.ctx
    if (!agentCtx || !agentCtx.tools) throw new Error('stratum-tool-restrict: у агента нет ctx.tools')
    agentCtx.effect(() => agentCtx.tools.restrict(filter), 'stratum-tool-restrict')
  })
}

export default { name, inject, apply }
