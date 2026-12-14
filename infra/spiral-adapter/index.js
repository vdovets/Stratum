/**
 * Spiral DSH adapter, contract v1.
 *
 * The adapter is the only layer modules use to reach DSH. This package does
 * not fork DSH, start processes, read credential values or open sockets; the
 * host object supplies those operations and owns their side effects.
 */
export const ADAPTER_CONTRACT_VERSION = 1
export const SUPPORTED_DSH = '0.2.2-rc.5'

export function isSupportedDsh(cli) {
  return cli === SUPPORTED_DSH
}

function call(host, path, args) {
  const keys = path.split('.')
  let owner = host
  for (const key of keys.slice(0, -1)) {
    if (!owner || typeof owner[key] !== 'object') {
      throw new Error(`adapter host missing ${path}`)
    }
    owner = owner[key]
  }
  const fn = owner?.[keys.at(-1)]
  if (typeof fn !== 'function') throw new Error(`adapter host missing ${path}`)
  return fn.apply(owner, args)
}

/**
 * Wrap a DSH host object in the Spiral v1 contract. The host is the only
 * place that knows DSH internals; all methods keep their original promises.
 */
export function createAdapter(host) {
  if (!host || typeof host !== 'object') throw new Error('adapter host required')
  return {
    contractVersion: ADAPTER_CONTRACT_VERSION,
    version: async () => {
      const v = await call(host, 'version', [])
      return {
        cli: v.cli,
        profile: v.profile,
        channel: v.channel,
        desktop: v.desktop ?? 'unverified',
        status: isSupportedDsh(v.cli) ? 'supported' : (String(v.cli).startsWith('0.3.') ? 'unverified' : 'unsupported'),
      }
    },
    plugins: {
      install: (spec) => call(host, 'plugins.install', [spec]),
      enable: (entryId) => call(host, 'plugins.enable', [entryId]),
      disable: (entryId) => call(host, 'plugins.disable', [entryId]),
      remove: (entryId) => call(host, 'plugins.remove', [entryId]),
      snapshot: () => call(host, 'plugins.snapshot', []),
      rollback: (snapshot) => call(host, 'plugins.rollback', [snapshot]),
      list: () => call(host, 'plugins.list', []),
    },
    events: {
      subscribe: (name, handler) => {
        if (typeof handler !== 'function') throw new Error('event handler required')
        // session/event listeners must not append or ask synchronously; queue them.
        const wrapped = name === 'session/event'
          ? (event) => { queueMicrotask(() => { try { handler(event) } catch { /* isolate one listener */ } }) }
          : handler
        const dispose = call(host, 'events.subscribe', [name, wrapped])
        if (typeof dispose !== 'function') throw new Error('event subscribe must return disposer')
        return dispose
      },
    },
    approvals: {
      ask: (request) => call(host, 'approvals.ask', [request]),
    },
    credentials: {
      describe: (ref) => call(host, 'credentials.describe', [ref]),
    },
    hotReload: {
      enabled: Boolean(host.hotReload?.enabled),
    },
    headless: {
      run: (task, options) => call(host, 'headless.run', [task, options]),
    },
  }
}
