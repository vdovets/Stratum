/**
 * Host half of the control bundle.
 *
 * Two jobs, both read-only for the agent:
 * - append an audit trail of approvals, subagent and job activity to a JSONL file;
 * - watch subagent budgets in shadow mode: it counts live children and records an
 *   overrun, but never blocks a call. Enforcement is a separate, later decision.
 */
import fs from 'node:fs'
import path from 'node:path'

export const name = 'stratum-control'
export const inject = ['approval']

const DEFAULT_DIR = '/workspace/docs/audit'

/** Append one JSON line; never throws into the caller. */
function append(dir, line) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString()
    const file = path.join(dir, `${stamp.slice(0, 7)}.jsonl`)
    fs.appendFileSync(file, `${JSON.stringify({ ts: stamp, ...line })}\n`)
  } catch {
    // Auditing must never break the turn.
  }
}

export function apply(ctx, config = {}) {
  const dir = typeof config.dir === 'string' && config.dir.length > 0 ? config.dir : DEFAULT_DIR
  const maxLive = Number(config.maxLiveSubagents) > 0 ? Number(config.maxLiveSubagents) : 3

  /** @type {Map<string, number>} live children per parent session */
  const live = new Map()
  /** @type {Map<string, number>} peak per parent session, for the daily digest */
  const peak = new Map()

  const sessionOf = (agent) => {
    try {
      return agent?.session?.header?.id
    } catch {
      return undefined
    }
  }

  ctx.on('approval/request', async (req, next) => {
    append(dir, {
      kind: 'approval-asked',
      session: sessionOf(req?.agent),
      callId: req?.callId,
      tool: req?.toolName,
      reason: typeof req?.reason === 'string' ? req.reason.replace(/\s+/g, ' ').trim().slice(0, 200) : undefined,
    })
    return next()
  })

  ctx.on('subagent/start', (info) => {
    try {
      const parent = info?.parentSessionId
      const count = (live.get(parent) ?? 0) + 1
      live.set(parent, count)
      const high = Math.max(peak.get(parent) ?? 0, count)
      peak.set(parent, high)
      append(dir, {
        kind: 'subagent-start',
        session: parent,
        child: info?.id,
        provider: info?.provider,
        live: count,
        overBudget: count > maxLive,
      })
      if (count > maxLive) {
        append(dir, { kind: 'budget-note', session: parent, live: count, maxLive })
        ctx.logger?.warn?.(`subagent budget: ${count} live (max ${maxLive})`)
      }
    } catch {
      // ignore
    }
  })

  ctx.on('subagent/end', (info) => {
    try {
      const parent = info?.parentSessionId
      const count = Math.max(0, (live.get(parent) ?? 0) - 1)
      live.set(parent, count)
      append(dir, { kind: 'subagent-end', session: parent, child: info?.id, live: count })
    } catch {
      // ignore
    }
  })

  for (const event of ['job/registered', 'job/settled']) {
    ctx.on(event, (data) => {
      try {
        append(dir, { kind: event, session: data?.owner, job: data?.jobId, jobKind: data?.kind, label: data?.label })
      } catch {
        // ignore
      }
    })
  }
}
