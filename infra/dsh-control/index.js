/**
 * Host half of the control bundle.
 *
 * Three duties, none of them answers for the user:
 * - audit trail of approvals, subagents, jobs and budget notes (JSONL);
 * - a narrow always-ask list for irreversible shell commands, even when the
 *   session runs with permission questions off;
 * - a safety net that returns an idle full-access session to `workspace-write`.
 */
import fs from 'node:fs'
import path from 'node:path'

export const name = 'stratum-control'
export const inject = ['approval', 'permissionPresets', 'tools']

const DEFAULT_DIR = '/workspace/docs/audit'
const DEFAULT_IDLE_MS = 10 * 60 * 1000
const DEFAULT_CALL_BUDGET = 150
const SPAWN = new Set(['subagent', 'subagent_fork', 'workflow'])
const FULL_ACCESS = new Set(['danger-full-access', 'auto', 'custom'])

/**
 * Irreversible shell effects worth one question even in full access.
 * Deliberately narrow: only things that cannot be undone by the next command.
 */
const IRREVERSIBLE = [
  [/\brm\s+-[a-z]*[rf][a-z]*\s+(-\S+\s+)*(\/|~|\/srv|\/etc|\/var|\/root|\/opt|\/home)\b/i, 'удаление файлов вне рабочей папки'],
  [/\bdocker\s+(system\s+)?(prune|rmi\s+-f|rm\s+-f)\b/i, 'удаление контейнеров или образов'],
  [/\b(DROP\s+(TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i, 'удаление данных в базе'],
  [/\b(systemctl|service)\s+(stop|restart|disable|mask)\b/i, 'остановка или перезапуск службы'],
  [/\b(reboot|shutdown|poweroff)\b/i, 'перезагрузка хоста'],
  [/\b(scp|rsync)\b[^|]*\s+\S+@\S+:/i, 'отправка файлов на другой хост'],
]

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

/** Short, single-line reason for the audit trail. */
function clean(value, limit = 200) {
  if (typeof value !== 'string') return undefined
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

export function apply(ctx, config = {}) {
  const dir = typeof config.dir === 'string' && config.dir.length > 0 ? config.dir : DEFAULT_DIR
  const maxLive = Number(config.maxLiveSubagents) > 0 ? Number(config.maxLiveSubagents) : 3
  const idleMs = Number(config.idleRevertMs) > 0 ? Number(config.idleRevertMs) : DEFAULT_IDLE_MS
  const callBudget = Number(config.callBudget) > 0 ? Number(config.callBudget) : DEFAULT_CALL_BUDGET
  const subagentFree = Number(config.subagentFree) > 0 ? Number(config.subagentFree) : 3
  const grantMs = Number(config.subagentGrantMinutes) > 0 ? Number(config.subagentGrantMinutes) * 60_000 : 15 * 60_000

  /** @type {Map<string, number>} live children per parent session */
  const live = new Map()
  /** @type {Map<string, { session: unknown, last: number }>} sessions seen through tool calls */
  const seen = new Map()
  /** @type {Map<string, number>} tool calls counted per session */
  const calls = new Map()
  /** @type {Map<string, number>} epoch ms until which a subagent pack is granted */
  const grants = new Map()

  const sessionOf = (agent) => {
    try {
      return agent?.session?.header?.id
    } catch {
      return undefined
    }
  }

  const presetOf = (session) => {
    try {
      return ctx.permissionPresets.current(session)
    } catch {
      return undefined
    }
  }

  const touch = (exec) => {
    try {
      const id = sessionOf(exec?.agent)
      if (id === undefined) return
      seen.set(id, { session: exec.agent.session, last: Date.now() })
    } catch {
      // ignore
    }
  }

  ctx.on('approval/request', async (req, next) => {
    const session = req?.agent?.session
    append(dir, {
      kind: 'approval-asked',
      session: sessionOf(req?.agent),
      callId: req?.callId,
      tool: req?.toolName,
      preset: presetOf(session),
      reason: clean(req?.reason),
    })
    return next()
  })

  ctx.on('tools/pre-execute', async (exec, next) => {
    try {
      touch(exec)
      const sessionId = sessionOf(exec?.agent)

      // Per-session call budget: ask once, never cut the turn.
      if (callBudget > 0 && sessionId !== undefined) {
        const used = (calls.get(sessionId) ?? 0) + 1
        calls.set(sessionId, used)
        if (used % callBudget === 0) {
          const outcome = await ctx.approval.request({
            agent: exec.agent,
            toolName: exec.name,
            callId: exec.callId,
            signal: exec.signal,
            reason: `tool-call budget: ${used} calls in this session — continue the turn?`,
          })
          if (outcome !== 'allowed-once') {
            append(dir, { kind: 'call-budget-denied', session: sessionId, used })
            return { kind: 'deny', reason: 'call budget refused' }
          }
          append(dir, { kind: 'call-budget-granted', session: sessionId, used })
        }
      }

      // Subagent packs: one question per pack, then work without questions.
      if (SPAWN.has(exec?.name) && sessionId !== undefined) {
        const count = live.get(sessionId) ?? 0
        if (count >= subagentFree) {
          const now = Date.now()
          const grant = grants.get(sessionId)
          if (grant === undefined || grant < now) {
            const outcome = await ctx.approval.request({
              agent: exec.agent,
              toolName: exec.name,
              callId: exec.callId,
              signal: exec.signal,
              reason: `subagent budget: ${count} live now (free tier ${subagentFree}) — allow this pack?`,
            })
            if (outcome !== 'allowed-once') {
              append(dir, { kind: 'subagent-budget-denied', session: sessionId, live: count })
              return { kind: 'deny', reason: 'subagent budget refused' }
            }
            grants.set(sessionId, now + grantMs)
            append(dir, { kind: 'subagent-budget-granted', session: sessionId, live: count, grantMinutes: Math.round(grantMs / 60000) })
          }
        }
      }

      const name = exec?.name
      const args = exec?.arguments
      if (name !== 'bash' || args === null || typeof args !== 'object') return next()
      const command = typeof args.command === 'string' ? args.command : ''
      if (command.length === 0) return next()

      const session = exec.agent?.session
      const preset = presetOf(session)
      if (preset === undefined || !FULL_ACCESS.has(preset)) return next()

      const hit = IRREVERSIBLE.find(([pattern]) => pattern.test(command))
      if (hit === undefined) return next()

      const outcome = await ctx.approval.request({
        agent: exec.agent,
        toolName: name,
        callId: exec.callId,
        signal: exec.signal,
        reason: `irreversible step under full access: ${hit[1]} — ${clean(command, 160)}`,
      })
      if (outcome === 'allowed-once') {
        append(dir, { kind: 'irreversible-allowed', session: sessionOf(exec.agent), command: clean(command, 160) })
        return next()
      }
      append(dir, { kind: 'irreversible-denied', session: sessionOf(exec.agent), command: clean(command, 160), outcome })
      return { kind: 'deny', reason: `irreversible step refused: ${hit[1]}` }
    } catch {
      return next()
    }
  })

  ctx.on('subagent/start', (info) => {
    try {
      const parent = info?.parentSessionId
      const count = (live.get(parent) ?? 0) + 1
      live.set(parent, count)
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

  // Safety net: an idle full-access session returns to workspace-write by itself.
  ctx.setInterval(() => {
    const now = Date.now()
    for (const [id, entry] of seen) {
      try {
        if (now - entry.last < idleMs) continue
        if (presetOf(entry.session) !== 'danger-full-access') continue
        ctx.permissionPresets.set(entry.session, 'workspace-write')
        append(dir, { kind: 'idle-revert', session: id, idleMs })
        entry.last = now
      } catch {
        // ignore
      }
    }
  }, 60_000)
}
