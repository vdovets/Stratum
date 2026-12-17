// Cordis-плагин для пресетов Spiral UI: узкий allow/deny инструментов агента.
// ВАЖНО: tools.restrict() работает только в скоупе агента (agent.ctx) — плагин
// включается дочерним плагином пресета, а не глобальным плагином профиля;
// глобальный вызов бросит ошибку (dsh-tools/src/index.ts:162). Пустой конфиг без
// полей allow/deny — no-op. `allow` действует на все унаследованные слои (глобальные
// и пресета), поэтому в пресетах перечисляются свои инструменты явно: `allow: []`
// скрывает и их (живой замер 17.12: остались только edit/read).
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
  // Cordis владеет ограничением через ctx.effect: при остановке плагина
  // (или агента) ограничение снимается само; события 'dispose' в Cordis нет.
  ctx.effect(() => ctx.tools.restrict(filter), 'stratum-tool-restrict')
}

export default { name, inject, apply }
