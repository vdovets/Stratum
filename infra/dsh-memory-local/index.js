/**
 * @file infra/dsh-memory-local/index.js
 * @role Host plugin: один инструмент `memory_search` поверх лёгкого локального
 *       каталога `scripts/memory.mjs` (FTS5/BM25). Без сети и ИИ; секреты
 *       маскирует скрипт; агент получает пути, строки и фрагменты (топ-5).
 * @exports TOOL_NAME, runMemorySearch, buildMemorySearchDefinition, apply
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const TOOL_NAME = 'memory_search'
export const name = 'stratum-memory-local'
export const inject = ['tools']
const VERSION = '0.1.0'
const MAX_QUERY = 2000
const DEFAULT_TIMEOUT_MS = 20000
const MAX_LIMIT = 10

/** Минимальное окружение дочернего процесса: без унаследованных секретов. */
export function safeEnv(base = process.env) {
  const out = {}
  for (const key of ['PATH', 'HOME', 'TMPDIR', 'LANG', 'DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR']) {
    if (base[key] !== undefined) out[key] = base[key]
  }
  return out
}

/**
 * Запускает scripts/memory.mjs фиксированным argv: --root/--query/--limit/--json.
 * Сеть не используется; таймаут и обрезка вывода ограничивают ущерб.
 */
export function runMemorySearch({ root = '/workspace', query, limit = 5, timeoutMs = DEFAULT_TIMEOUT_MS, script = null, env = safeEnv() } = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: 'query is required' }
  if (q.length > MAX_QUERY) return { ok: false, error: `query too long (max ${MAX_QUERY} chars)` }
  const n = Number.isInteger(limit) ? Math.min(MAX_LIMIT, Math.max(1, limit)) : 5
  const target = script || join(root, 'scripts', 'memory.mjs')
  if (!existsSync(target)) return { ok: false, error: `memory script not found: ${target}` }
  try {
    const out = execFileSync(process.execPath, [target, '--root', root, '--query', q, '--limit', String(n), '--json'], {
      cwd: root,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    })
    const result = JSON.parse(out)
    return { ok: true, ...result }
  } catch (error) {
    const tail = String(error?.stderr || '').trim().split('\n').slice(-1)[0] || ''
    return { ok: false, error: String(error?.message || 'memory search failed') + (tail ? `: ${tail}` : '') }
  }
}

export function buildMemorySearchDefinition({ root = '/workspace', timeoutMs = DEFAULT_TIMEOUT_MS, runner = runMemorySearch } = {}) {
  return {
    name: TOOL_NAME,
    description:
      'Search project memory locally: docs, session cards, inbox and recall history (FTS5/BM25, offline, no AI). Returns top fragments with path, line and text; use for "where did we discuss X".',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Question or keywords in any language.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Fragments to return (default 5, max 10).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          query: { type: 'string' },
          outcome: { type: 'string' },
          snapshot: { type: 'object', additionalProperties: true },
          fragments: { type: 'array', items: { type: 'object', additionalProperties: true } },
          error: { type: 'string' },
        },
        required: ['ok'],
        additionalProperties: false,
      },
      render(_args, value) {
        if (!value || value.ok !== true) return [{ type: 'text', text: `memory_search: ${value?.error || 'failed'}` }]
        if (!Array.isArray(value.fragments) || !value.fragments.length) {
          return [{ type: 'text', text: `memory_search: nothing found (${value.outcome || 'no_results'})` }]
        }
        const lines = value.fragments.map((f, i) => {
          const where = f.ref ? `${f.path} (map ${f.ref})` : `${f.path}:${f.line}`
          const text = String(f.text || '').replace(/\s+/g, ' ').slice(0, 220)
          return `${i + 1}. ${where} — ${text}`
        })
        return [{ type: 'text', text: `memory_search (${value.snapshot?.builtAt || 'snapshot'}):\n${lines.join('\n')}` }]
      },
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      const query = String(args?.query ?? '')
      const limit = args?.limit
      const result = runner({ root, query, limit, timeoutMs })
      if (!result.ok) throw new Error(result.error || 'memory search failed')
      return result
    },
  }
}

export function apply(ctx, config = {}) {
  const tools = ctx?.tools
  if (!tools || typeof tools.register !== 'function') {
    ctx?.logger?.warn?.('@stratum/memory-local: нет ctx.tools — инструмент не зарегистрирован')
    return
  }
  const root = String(config.root || '/workspace')
  const timeoutMs = Number.isInteger(config.timeoutMs) ? config.timeoutMs : DEFAULT_TIMEOUT_MS
  const definition = buildMemorySearchDefinition({ root, timeoutMs })
  ctx.effect?.(() => {
    const unregister = tools.register(definition)
    return () => {
      if (typeof unregister === 'function') unregister()
    }
  })
  ctx.logger?.info?.(`@stratum/memory-local ${VERSION}: инструмент ${TOOL_NAME} зарегистрирован (root ${root})`)
}
