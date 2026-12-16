// Cordis-плагин для пресетов Spiral Home: узкий allow/deny инструментов агента.
// ВАЖНО: tools.restrict() работает только в скоупе агента (agent.ctx) — плагин
// включается дочерним плагином пресета, а не глобальным плагином профиля;
// глобальный вызов бросит ошибку (dsh-tools/src/index.ts:162). Пустой конфиг без
// полей allow/deny — no-op, а явный пустой `allow: []` — валидный запрет всех
// унаследованных глобальных инструментов (свои инструменты пресета остаются).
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
  const dispose = ctx.tools.restrict(filter)
  if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => { try { dispose() } catch { /* уже снято */ } })
  }
}

export default { name, inject, apply }
