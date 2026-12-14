/**
 * E0.5 approval probe. Load in an isolated DSH_HOME through --patch.
 * Without SPIKE_APPROVAL_POLICY it exercises the no-answerer path (`ask`);
 * with SPIKE_APPROVAL_POLICY=never it proves deterministic rejection.
 * The real request is deferred: calling append synchronously inside the
 * session/event listener re-enters an active append and throws.
 */
export const name = 'stratum-dsh-spike-approval'
export const inject = ['agents', 'approval']

const done = new Set()

export function apply(ctx) {
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/start' || done.has(session.id)) return
    done.add(session.id)
    const agent = ctx.agents.get(session.id)
    if (!agent) {
      console.error('SPIKE_APPROVAL no-agent')
      return
    }
    const policy = process.env.SPIKE_APPROVAL_POLICY
    setTimeout(async () => {
      try {
        if (policy) {
          ctx.approval.setPolicy(agent, policy)
          console.error('SPIKE_APPROVAL policy=' + ctx.approval.overrideOf(session))
        }
        const outcome = await ctx.approval.request({
          agent,
          toolName: 'dsh-spike',
          reason: policy ? 'E0.5 policy probe' : 'E0.5 no-answerer probe',
        })
        console.error('SPIKE_APPROVAL outcome=' + outcome)
      } catch (error) {
        console.error('SPIKE_APPROVAL error=' + (error?.message || String(error)))
      }
    }, 0)
  })
}
