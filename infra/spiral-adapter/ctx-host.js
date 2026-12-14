/**
 * Host bridge from a real DSH plugin context to the adapter host shape.
 * The caller passes the current agent (the existing approval path needs it);
 * no DSH import, no credential reads and no implicit default agent.
 */
export function createCtxHost(ctx, { agent, version } = {}) {
  if (!ctx || typeof ctx !== 'object') throw new Error('ctx required')
  return {
    version: async () => version ?? { cli: 'unknown', profile: 'unknown', channel: 'web' },
    plugins: {
      install: (spec) => delegate(ctx, 'plugins.install', spec),
      enable: (id) => delegate(ctx, 'plugins.enable', id),
      disable: (id) => delegate(ctx, 'plugins.disable', id),
      remove: (id) => delegate(ctx, 'plugins.remove', id),
      snapshot: () => delegate(ctx, 'plugins.snapshot'),
      rollback: (snapshot) => delegate(ctx, 'plugins.rollback', snapshot),
      list: () => delegate(ctx, 'plugins.list'),
    },
    events: {
      subscribe: (name, handler) => {
        if (typeof ctx.on !== 'function') throw new Error('ctx.on required')
        const dispose = ctx.on(name, handler)
        return typeof dispose === 'function' ? dispose : () => {}
      },
    },
    approvals: {
      ask: async (request) => {
        const approval = ctx.approval ?? ctx.approvals
        if (!approval || typeof approval.request !== 'function') return 'unavailable'
        const who = request.agent ?? agent
        if (!who) return 'unavailable'
        try {
          return await approval.request({
            agent: who,
            toolName: request.tool,
            callId: request.callId,
            signal: request.signal,
            reason: request.body ?? request.title,
          })
        } catch {
          return 'unavailable'
        }
      },
    },
    credentials: {
      describe: (ref) => delegate(ctx, 'credentials.describe', ref, () => ({ configured: false, writable: false })),
    },
    hotReload: {
      get enabled() {
        try { return Boolean(ctx.hotReload?.enabled) } catch { return false }
      },
    },
    headless: { run: (task, options) => delegate(ctx, 'headless.run', task, options) },
  }
}

function delegate(ctx, path, a, b) {
  let owner = ctx
  const keys = path.split('.')
  for (const key of keys.slice(0, -1)) {
    owner = owner?.[key]
  }
  const fn = owner?.[keys.at(-1)]
  return typeof fn === 'function' ? fn.call(owner, a, b) : Promise.reject(new Error(`ctx missing ${path}`))
}
