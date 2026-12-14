/**
 * E2.4.1 probe in an isolated DSH: real turn/start event, real agent,
 * existing ctx.approval.request, adapter action gate and a caller-owned journal.
 * The approval responder is a test-only stand-in selected by SLICE_APPROVAL;
 * it is not an owner channel and must not be installed in a live profile.
 */
import { writeFileSync } from 'node:fs'
import { createAdapter } from '../../../infra/spiral-adapter/index.js'
import { createCtxHost } from '../../../infra/spiral-adapter/ctx-host.js'
import { runAction } from '../../../infra/spiral-adapter/action-gate.js'

export const name = 'stratum-e2-slice-probe'
export const inject = ['agents', 'approval']

const done = new Set()

export function apply(ctx) {
  const mode = process.env.SLICE_APPROVAL || 'none'
  const journalFile = process.env.SLICE_JOURNAL
  const effectFile = process.env.SLICE_EFFECT
  ctx.on('approval/request', async (request, next) => {
    if (mode === 'allow') return 'allowed-once'
    if (mode === 'reject') return 'rejected'
    if (mode === 'cancel') return 'cancelled'
    if (mode === 'timeout') return new Promise(() => {})
    return next()
  })
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/start' || done.has(session.id)) return
    done.add(session.id)
    const agent = ctx.agents.get(session.id)
    if (!agent) { console.error('SLICE no-agent'); return }
    setTimeout(async () => {
      try {
        const adapter = createAdapter(createCtxHost(ctx, { agent }))
        const a = await runAction(adapter, 'tags.state', { journalFile })
        const b = await runAction(adapter, 'module.docs', { journalFile })
        console.error('SLICE A', a.allowed, a.journaled)
        console.error('SLICE B', b.allowed, b.journaled)
        const ac = mode === 'timeout' ? new AbortController() : null
        if (ac) setTimeout(() => ac.abort(), 500)
        const req = ac ? { request: { signal: ac.signal } } : {}
        const c = await runAction(adapter, 'module.disable', { journalFile, ...req })
        console.error('SLICE C', c.allowed, c.journaled, 'mode=' + mode)
        const d = await runAction(adapter, 'tags.tag', { journalFile, ...req, request: { ...(req.request ?? {}), body: 'e2-slice' } })
        console.error('SLICE D', d.allowed, d.journaled, 'mode=' + mode)
        if (d.allowed) writeFileSync(effectFile, 'allowed-once effect\n')
        else console.error('SLICE NO_EFFECT')
      } catch (error) {
        console.error('SLICE ERROR ' + (error?.message || String(error)))
      }
    }, 0)
  })
}
