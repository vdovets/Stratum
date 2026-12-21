/**
 * Per-session GenUI prompt tier: Off/Mini/Standard/Plus without touching the renderer.
 * The dsh-genui plugin keeps owning the global prompt section and the card renderer;
 * this plugin shadows the prompt section only for sessions with a stored tier via
 * the system-prompt/assemble waterfall. Prompt texts for the three non-off tiers are
 * extracted from the installed dsh-genui module (its exported apply registers the
 * section with a fake context); if that dependency is unavailable the global tier
 * stays in effect (Off still removes the section).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'stratum-genui-session'
export const inject = ['connection', 'systemPrompt']
export const VERSION = '0.1.0'
export const MODES = ['off', 'mini', 'standard', 'plus']
export const INHERIT = 'inherit'
const ROUTES = '/api/stratum-genui-session'
const SESSION_RE = /^[A-Za-z0-9._:-]{1,128}$/
const TIER_TEXT_KEYS = ['mini', 'standard', 'plus']
let tierCache = null
let warned = false

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}

function storePath(root) { return join(root, 'var', 'spiral', 'genui-sessions.json') }
function auditPath(root) { return join(root, 'var', 'spiral', 'genui-sessions.jsonl') }

/** Stored per-session overrides: `{ sessionId: { mode, updatedAt, source } }`. */
export function readOverrides(root) {
  const raw = readJson(storePath(root), null)
  if (!raw || typeof raw !== 'object' || !raw.sessions || typeof raw.sessions !== 'object') return {}
  const out = {}
  for (const [id, value] of Object.entries(raw.sessions)) {
    if (!SESSION_RE.test(id)) continue
    const mode = value && value.mode
    if (!MODES.includes(mode)) continue
    out[id] = { mode, updatedAt: String(value.updatedAt || ''), source: String(value.source || '') }
  }
  return out
}

/** Validate and persist one override; `inherit` removes it. Returns the previous effective mode. */
export function setOverride({ root, sessionId, mode, confirm = false, source = 'spiral-ui', now = new Date() }) {
  if (confirm !== true) return { status: 400, body: { ok: false, error: 'confirm-required', message: 'нужно подтверждение confirm: true' } }
  if (!SESSION_RE.test(String(sessionId || ''))) return { status: 400, body: { ok: false, error: 'bad-session', message: 'некорректный id сессии' } }
  if (!MODES.includes(mode) && mode !== INHERIT) return { status: 400, body: { ok: false, error: 'bad-mode', message: 'неизвестный тир GenUI' } }
  const current = readOverrides(root)
  const previous = current[sessionId]?.mode || INHERIT
  const next = {}
  for (const [id, value] of Object.entries(current)) {
    if (id !== sessionId) next[id] = value
  }
  if (mode !== INHERIT) next[sessionId] = { mode, updatedAt: now.toISOString(), source }
  const file = storePath(root)
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp-${process.pid}`
    writeFileSync(tmp, JSON.stringify({ version: 1, sessions: next }, null, 2) + '\n')
    renameSync(tmp, file)
    mkdirSync(dirname(auditPath(root)), { recursive: true })
    appendFileSync(auditPath(root), JSON.stringify({ ts: now.toISOString(), sessionId, from: previous, to: mode, source }) + '\n')
  } catch {
    return { status: 500, body: { ok: false, error: 'write', message: 'не удалось сохранить персональный тир' } }
  }
  return { status: 200, body: { ok: true, version: VERSION, sessionId, from: previous, mode } }
}

/** Per-session mode with parent fallback for subagent sessions; undefined = inherit global. */
export function resolveSessionMode(root, session) {
  if (!session) return undefined
  const overrides = readOverrides(root)
  const direct = overrides[String(session.id || session.header?.id || '')]
  if (direct) return direct.mode
  const parent = session.header?.parentSession
  if (parent && overrides[String(parent)]) return overrides[String(parent)].mode
  return undefined
}

/**
 * Extract the three non-off prompt texts from a dsh-genui-like module by calling
 * its exported apply with a fake context and capturing the registered section.
 */
export function extractTierTexts(moduleApi, sectionName = 'genui:cards') {
  if (!moduleApi || typeof moduleApi.apply !== 'function') throw new Error('genui module has no apply')
  const out = {}
  for (const tier of TIER_TEXT_KEYS) {
    const sections = []
    const fakeCtx = {
      systemPrompt: { section: (section) => { sections.push(section); return () => {} } },
      effect: (fn) => { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {} },
      on: () => () => {},
      inject: () => {},
      logger: { debug() {}, warn() {} },
      webServer: { register: () => () => {} },
    }
    moduleApi.apply(fakeCtx, { sectionOrder: 80, sectionName, promptEnabled: true, promptMode: tier, showPromptToggle: true })
    const text = sections.find((s) => s.name === sectionName)?.text
    if (typeof text !== 'string' || !text) throw new Error(`genui prompt text missing for ${tier}`)
    out[tier] = text
  }
  return out
}

function genuiModuleCandidates(config = {}) {
  const list = []
  if (config.genuiModulePath) list.push(String(config.genuiModulePath))
  if (process.env.DSH_GENUI_MODULE) list.push(process.env.DSH_GENUI_MODULE)
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profile = process.env.DSH_PROFILE || 'web'
  list.push(join(home, 'profiles', profile, 'node_modules', 'dsh-genui', 'lib', 'index.js'))
  list.push('/root/.dsh/profiles/web/node_modules/dsh-genui/lib/index.js')
  list.push(join(process.cwd(), 'node_modules', 'dsh-genui', 'lib', 'index.js'))
  return [...new Set(list)]
}

/** Load and cache tier texts; accepts config.tierTexts for tests or offline deployments. */
export async function loadTierTexts(config = {}, sectionName = 'genui:cards') {
  if (config.tierTexts && TIER_TEXT_KEYS.every((k) => typeof config.tierTexts[k] === 'string')) {
    return Object.fromEntries(TIER_TEXT_KEYS.map((k) => [k, config.tierTexts[k]]))
  }
  const modulePath = genuiModuleCandidates(config).find((p) => existsSync(p))
  if (!modulePath) throw new Error('dsh-genui module not found')
  if (tierCache && tierCache.modulePath === modulePath && tierCache.sectionName === sectionName) return tierCache.texts
  try {
    const moduleApi = await import(pathToFileURL(modulePath).href)
    const texts = extractTierTexts(moduleApi, sectionName)
    tierCache = { modulePath, sectionName, texts }
    return texts
  } catch (e) {
    throw new Error(`не удалось извлечь тексты dsh-genui: ${e?.message || e}`)
  }
}

function parseSessionId(url) {
  try {
    const id = new URL(url, 'http://localhost').searchParams.get('session') || ''
    return SESSION_RE.test(id) ? id : ''
  } catch { return '' }
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const sectionName = String(config.sectionName || 'genui:cards')
  let tierTexts = null
  const ensureTierTexts = async () => {
    if (tierTexts) return tierTexts
    try {
      tierTexts = await loadTierTexts(config, sectionName)
    } catch (e) {
      if (!warned) {
        warned = true
        ctx.logger?.warn?.(`@stratum/genui-session: персональные тиры кроме Off недоступны — ${e?.message || e}`)
      }
    }
    return tierTexts
  }
  if (typeof ctx.on === 'function') {
    ctx.on('system-prompt/assemble', async (assembly, context, next) => {
      const result = await next()
      const mode = resolveSessionMode(root, context?.agent?.session)
      if (!mode || !Array.isArray(result?.sections)) return result
      const index = result.sections.findIndex((s) => s?.name === sectionName)
      if (index < 0) return result
      if (mode === 'off') return { ...result, sections: result.sections.filter((s) => s?.name !== sectionName) }
      const texts = await ensureTierTexts()
      if (!texts || typeof texts[mode] !== 'string') return result
      const sections = result.sections.map((s, i) => (i === index ? { ...s, text: texts[mode] } : s))
      return { ...result, sections }
    }, { prepend: true })
  }
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/genui-session: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const overrides = readOverrides(root)
      const session = parseSessionId(request?.url)
      const body = { ok: true, version: VERSION, modes: MODES, inherit: INHERIT, sectionName, overrides }
      if (session) body.session = { id: session, mode: overrides[session]?.mode || INHERIT }
      return json(body)
    },
  }
  const setRoute = {
    path: `${ROUTES}/set`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json', message: 'нужен JSON' }, 400) }
      const payload = { sessionId: String(body?.sessionId || ''), mode: body?.mode, confirm: body?.confirm === true, source: 'spiral-ui' }
      const result = setOverride({ root, ...payload })
      return json(result.body, result.status)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/genui-session: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(setRoute), '@stratum/genui-session: установка тира')
  ctx.logger?.info?.(`@stratum/genui-session: маршруты ${ROUTES}/state и /set`)
}
