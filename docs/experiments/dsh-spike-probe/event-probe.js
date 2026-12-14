/**
 * E0.5 live-event probe. Load it in an isolated DSH_HOME through --patch;
 * it only prints the first session events and owns no persistence.
 */
export const name = 'stratum-dsh-spike-event'

export function apply(ctx) {
  console.error('SPIKE_LOADED')
  ctx.on('session/created', (session) => console.error('SPIKE_EVENT session/created', session?.id))
  ctx.on('session/event', (session, event) => {
    const extra = ['approval/policy', 'permission/preset', 'sandbox/mode'].includes(event?.type) ? JSON.stringify(event.data) : event?.seq
    console.error('SPIKE_EVENT session/event', event?.type, extra)
  })
}
