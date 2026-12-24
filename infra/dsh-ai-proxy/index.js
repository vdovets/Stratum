/**
 * Host half of @stratum/ai-proxy (E3.2): policy, cache and per-module token
 * accounting at the DSH `llm/stream` waterfall. No external network, no secrets.
 */
import { createHash } from 'node:crypto'

export const name = 'stratum-ai-proxy'
export const inject = ['llm']
const ROUTES = '/api/stratum-ai-proxy'
const VERSION = '0.1.0'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = stable(value[key])
    }
    return out
  }
  return value
}

export function requestKey(options) {
  const { signal: _signal, ...rest } = options || {}
  return createHash('sha256').update(JSON.stringify(stable(rest))).digest('hex')
}

export function usageTokens(usage) {
  if (!usage || typeof usage !== 'object') return 0
  return ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']
    .reduce((sum, key) => sum + (Number(usage[key]) > 0 ? Number(usage[key]) : 0), 0)
}

function denialChunks(reason) {
  const text = `AI-прокси: запрос отклонён политикой — ${reason}. Вызов провайдера не выполнялся.`
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

async function* replay(chunks) {
  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== 'object') continue
    yield { ...chunk }
  }
}

export function apply(ctx, config = {}) {
  const enabled = config.enabled !== false
  const denyProviders = new Set((config.denyProviders || []).map(String))
  const denyModels = new Set((config.denyModels || []).map(String))
  const denyRoutes = (config.denyRoutes || []).map((pattern) => {
    try { return new RegExp(pattern, 'i') } catch { return null }
  }).filter(Boolean)
  const cacheEnabled = config.cache?.enabled === true
  const cacheMax = Math.max(1, Number(config.cache?.maxEntries) || 64)
  const cache = new Map()
  const emptyModule = () => ({ requests: 0, denied: 0, cacheHits: 0, tokens: 0, savedTokens: 0 })
  const stats = { requests: 0, denied: 0, cacheHits: 0, tokens: 0, savedTokens: 0, byModule: {} }
  const moduleOf = (options) => String(options?.purpose || 'chat')
  const moduleStats = (options) => (stats.byModule[moduleOf(options)] ||= emptyModule())

  if (typeof ctx.on === 'function') {
    ctx.on('llm/stream', (options, next) => {
      if (!enabled) return next()
      stats.requests++
      const mod = moduleStats(options)
      mod.requests++
      const provider = String(options?.provider || '')
      const model = String(options?.model || '')
      const route = `${provider}/${model}`
      let reason = ''
      if (denyProviders.has(provider)) reason = `провайдер «${provider}» запрещён`
      else if (denyModels.has(model)) reason = `модель «${model}» запрещена`
      else if (denyRoutes.some((re) => re.test(route))) reason = `маршрут «${route}» запрещён`
      if (reason) {
        stats.denied++
        mod.denied++
        return replay(denialChunks(reason))
      }
      const key = cacheEnabled ? requestKey(options) : ''
      if (cacheEnabled && cache.has(key)) {
        const entry = cache.get(key)
        stats.cacheHits++
        mod.cacheHits++
        stats.savedTokens += entry.tokens
        mod.savedTokens += entry.tokens
        return replay(entry.chunks)
      }
      return (async function* () {
        const chunks = []
        let callTokens = 0
        let cacheable = cacheEnabled && !(Array.isArray(options?.tools) && options.tools.length > 0)
        let finishedStop = false
        for await (const chunk of next()) {
          chunks.push(chunk)
          if (chunk?.type === 'usage') callTokens += usageTokens(chunk.usage)
          if (chunk?.type === 'tool-call-delta' || chunk?.type === 'block-start' && chunk?.blockType === 'tool-call') cacheable = false
          if (chunk?.type === 'finish' && chunk?.reason?.kind === 'stop') finishedStop = true
          yield chunk
        }
        stats.tokens += callTokens
        mod.tokens += callTokens
        if (cacheEnabled && cacheable && finishedStop) {
          if (cache.size >= cacheMax) cache.delete(cache.keys().next().value)
          cache.set(key, { chunks, tokens: callTokens })
        }
      })()
    })
  }

  if (typeof ctx.connection?.fetch?.register === 'function') {
    ctx.connection.fetch.register({
      path: `${ROUTES}/state`,
      methods: ['GET'],
      requestBody: 'buffered',
      async fetch() {
        return json({
          ok: true,
          version: VERSION,
          enabled,
          cache: { enabled: cacheEnabled, entries: cache.size, maxEntries: cacheMax },
          stats: { ...stats, byModule: { ...stats.byModule } },
        })
      },
    })
  } else {
    ctx.logger?.warn?.('@stratum/ai-proxy: нет ctx.connection.fetch — отчёт /state не зарегистрирован')
  }
  return { stats, cache }
}
