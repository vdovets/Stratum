/**
 * Action gate: connects @stratum/tags action classes to the existing DSH
 * approval path and to a journal callback. C/D always ask; A/B never ask.
 * A missing answer is a denial (fail-closed). This module does not decide
 * credentials or render an approval UI.
 */
import { authorizeAction, classifyAction } from '../dsh-tags/actions.js'

export async function runAction(adapter, id, options = {}) {
  const meta = classifyAction(id)
  let ownerApproved = false

  if (meta.requiresApproval) {
    try {
      const outcome = await adapter.approvals.ask({
        ...(options.request ?? {}),
        title: meta.title,
        tool: id,
      })
      ownerApproved = outcome === 'allowed-once'
    } catch {
      ownerApproved = false
    }
  }

  return authorizeAction(id, {
    ownerApproved,
    journal: options.journal,
  })
}
