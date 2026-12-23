/** API v1 write handlers: approval request/list and approval-gated reglament propose. Fail-closed. */
import { createApproval, listApprovals, consumeApproval, decideApproval } from './api-approval.mjs'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function validTaskId(v) { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v) }

export function approvalDecideHandler({ root, by = 'owner-web', now } = {}) {
  return async function approvalDecide(request) {
    let body
    try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
    const id = typeof body?.id === 'string' ? body.id : ''
    const decision = body?.decision === 'allow' || body?.decision === 'reject' ? body.decision : ''
    if (!decision) return json({ ok: false, error: 'bad-decision' }, 400)
    const note = typeof body?.note === 'string' ? body.note : ''
    const r = decideApproval(root, id, decision, { note, by, ...(now === undefined ? {} : { now: typeof now === 'function' ? now() : now }) })
    if (!r.ok) {
      const status = r.error === 'bad-id' || r.error === 'bad-decision' ? 400 : r.error === 'not-found' ? 404 : r.error === 'not-pending' || r.error === 'expired' ? 409 : 500
      return json({ ok: false, error: r.error }, status)
    }
    return json({ ok: true, approval: r.approval })
  }
}

export function approvalHandlers({ root, proposeRoute, notifyApproval }) {
  return {
    async approvalRequest(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      const action = typeof body?.action === 'string' ? body.action.trim() : ''
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
      const r = createApproval(root, { action, reason })
      if (!r.ok) return json({ ok: false, error: r.error }, r.error === 'bad-action' || r.error === 'bad-reason' ? 400 : 500)
	      if (typeof notifyApproval === 'function') {
	        try { Promise.resolve(notifyApproval({ root, approval: r.approval })).catch(() => {}) } catch {}
	      }
	      return json({ ok: true, approval: r.approval }, 201)
    },
    async approvalList() {
      const r = listApprovals(root)
      if (!r.ok) return json({ ok: false, error: r.error }, 500)
      return json({ ok: true, items: r.items })
    },
    async reglamentPropose(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
      if (!validTaskId(taskId)) return json({ ok: false, error: 'bad-task', message: 'нужен taskId' }, 400)
      if (body?.confirm !== true) return json({ ok: false, error: 'confirm-required', message: 'нужно confirm:true' }, 400)
      const approvalId = typeof body?.approvalId === 'string' ? body.approvalId : ''
      if (!approvalId) return json({ ok: false, error: 'approval-required', code: 'missing-approval', message: 'нужен approvalId: запись только через approval' }, 428)
      // Consume BEFORE any write: one-shot, action-bound, unexpired; failure denies the write.
      const used = consumeApproval(root, approvalId, 'reglament-propose:' + taskId)
      if (!used.ok) return json({ ok: false, error: 'approval-required', code: used.error, message: 'approval не разрешает эту запись' }, used.error === 'not-found' ? 404 : 409)
      try {
        // Existing legacy route keeps confirm:true; v1 already verified the owner approval above.
        const inner = await proposeRoute.fetch(new Request('http://stratum.local/api/stratum-spiral-home/reglament/propose', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId, confirm: true }),
        }))
        const text = await inner.text()
        return new Response(text, { status: inner.status, headers: { 'content-type': inner.headers.get('content-type') || 'application/json; charset=utf-8' } })
      } catch (err) {
        return json({ ok: false, error: 'propose-failed', message: String(err && err.message || err).slice(0, 400) }, 502)
      }
    },
  }
}
