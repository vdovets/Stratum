// Cordis-плагин для пресетов Spiral Home: узкий allow/deny инструментов агента.
// ВАЖНО: tools.restrict() работает только в скоупе агента (agent.ctx) — плагин
// включается дочерним плагином пресета, а не глобальным плагином профиля;
// глобальный вызов бросит ошибку (dsh-tools/src/index.ts:162). Пустой фильтр — no-op.
export const name = 'stratum-tool-restrict'
export const inject = ['tools']

export function buildFilter(config = {}) {
  const allow = Array.isArray(config.allow) && config.allow.length ? config.allow.map(String) : undefined
  const deny = Array.isArray(config.deny) && config.deny.length ? config.deny.map(String) : undefined
  if (!allow && !deny) return undefined
  return { ...(allow ? { allow } : {}), ...(deny ? { deny } : {}) }
}

export function apply(ctx, config = {}) {
  const filter = buildFilter(config)
  if (!filter) return
  const dispose = ctx.tools.restrict(filter)
  if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => { try { dispose() } catch { /* уже снято */ } })
  }
}

export default { name, inject, apply }
