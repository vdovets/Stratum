/**
 * E0.5 lifecycle probe: the smallest host-only bundle that can be observed
 * through plugin_manager. It owns no route, no tool and no persistent state.
 */
export const name = 'stratum-dsh-spike'

export function apply(ctx) {
  console.error('SPIKE_LOADED')
  ctx.logger?.info?.('stratum-dsh-spike: loaded')
  ctx.effect?.(() => {
    globalThis.__stratumDshSpike = { loaded: true, at: new Date().toISOString() }
    return () => {
      delete globalThis.__stratumDshSpike
    }
  }, 'stratum-dsh-spike: lifecycle')
}
