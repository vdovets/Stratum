/**
 * Runtime barrier for vision in DSH: hides read_image from model-facing tools,
 * denies its execution, and replaces image content blocks in each agent step
 * with an OCR-first text notice. Allow explicitly by config, state file, or the
 * guarded same-origin route. No network, no model calls, no secrets.
 */
import fs from 'node:fs'
import path from 'node:path'

export const name = 'stratum-vision-guard'
export const inject = ['tools', 'connection']
export const VERSION = '0.1.3'

export const VISION_NOTE =
  '🖼 Изображение не передано модели: действует runtime-барьер vision/read_image (@stratum/vision-guard). ' +
  'Сначала софт без ИИ: `node scripts/image-info.mjs --ocr <файл>` (tesseract), `scripts/pdf-text.mjs`, ' +
  '`scripts/web-text.mjs`. Vision/read_image — только для визуального вывода; владелец включает allow явно.'
const ROUTES = '/api/stratum-vision-guard'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Replace image blocks except those in user messages (the owner's chat input). */
export function stripImageBlocks(messages, note = VISION_NOTE, options = {}) {
  const allowUserImages = options.allowUserImages !== false
  let removed = 0
  const out = (Array.isArray(messages) ? messages : []).map((message) => {
    if (!message || !Array.isArray(message.content)) return message
    if (allowUserImages && message.role === 'user') return message
    let changed = false
    const content = message.content.map((part) => {
      if (part && part.type === 'image') {
        removed++
        changed = true
        return { type: 'text', text: note }
      }
      return part
    })
    return changed ? { ...message, content } : message
  })
  return { messages: out, removed }
}

function visionTweak(root) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'var', 'token-tweaks.json'), 'utf8'))
    return !raw || raw.visionGuard !== false
  } catch {
    return true
  }
}

const PROTECTED_STATE = /(?:^|\/)(?:token-tweaks\.json|vision-guard\.json)$/

/** Пишет ли шелл в файлы состояния (а не читает/упоминает их в аргументах). */
export function bashWritesProtected(command) {
  const cmd = String(command || '')
  if (!/(?:token-tweak|vision-guard)/.test(cmd)) return false
  if (/\b(?:tee|cp|mv|rm|ln|install|truncate|chmod|chown|touch)\b[^\n]*?(?:token-tweaks\.json|vision-guard\.json)/.test(cmd)) return true
  if (/\bsed\s+-i\b[^\n]*?(?:token-tweaks\.json|vision-guard\.json)/.test(cmd)) return true
  const re = /(?:^|[\s;|&])[0-9]?>>?\s*([^\s;|&]+)/g
  let m
  while ((m = re.exec(cmd)) !== null) {
    const target = String(m[1] || '').replace(/^['"]|['"]$/g, '')
    if (PROTECTED_STATE.test(target)) return true
  }
  // Косвенная запись через переменную (echo x > $f, где f ссылается на файл состояния).
  if (/(?:^|[\s;|&])[0-9]?>>?\s*['"]?\$\{?[A-Za-z_][A-Za-z0-9_]*\}?/.test(cmd)) return true
  // Скрипт пишет в файл состояния — только при явном признаке записи.
  if (/\b(?:node|python3?|perl|powershell|pwsh)\b/i.test(cmd)
    && /writeFileSync|writeFile|appendFile|createWriteStream|\.write_text\(|\.write\(|open\([^)]*['"](?:w|a|w\+)|Set-Content|Out-File|Add-Content/i.test(cmd)) return true
  return false
}

function touchesProtected(exec) {
  const name = String(exec?.name || '')
  const args = exec?.arguments && typeof exec.arguments === 'object' ? exec.arguments : {}
  const isProtected = (v) => /(?:^|\/)(?:token-tweaks\.json|vision-guard\.json)$/.test(String(v || '').replace(/\\/g, '/').replace(/^\.\//, ''))
  if (name === 'write' || name === 'edit') return isProtected(args.file_path ?? args.path ?? args.file)
  if (name === 'apply_patch') {
    const patch = String(args.patch ?? args.input ?? args.diff ?? '')
    return patch.split('\n').some((line) => /^(?:\*\*\* (?:Update|Add|Delete) File:|--- a\/|\+\+\+ b\/)/.test(line) && /token-tweaks\.json|vision-guard\.json/.test(line))
  }
  if (name === 'bash' || name === 'shell') {
    return bashWritesProtected(args.command ?? args.cmd ?? '')
  }
  return false
}

function readAllowFile(file) {
  if (!fs.existsSync(file)) return { allow: false, until: null, source: 'default' }
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return { allow: false, until: null, source: 'unreadable' }
  }
  if (!raw || typeof raw !== 'object' || raw.allow !== true) return { allow: false, until: null, source: 'file' }
  const until = typeof raw.until === 'string' && raw.until ? raw.until : null
  if (until) {
    const ms = Date.parse(until)
    if (!Number.isFinite(ms) || ms <= Date.now()) return { allow: false, until, source: 'expired' }
  }
  return { allow: true, until, source: 'file' }
}

function writeAllowFile(file, body) {
  if (!body || typeof body.allow !== 'boolean') throw new Error('allow должен быть boolean')
  let until = null
  if (body.until !== undefined && body.until !== null && body.until !== '') {
    if (typeof body.until !== 'string' || !Number.isFinite(Date.parse(body.until))) {
      throw new Error('until должен быть ISO-датой')
    }
    until = body.until
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  const payload = { allow: body.allow, ...(until ? { until } : {}) }
  try {
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', { mode: 0o644 })
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.unlinkSync(tmp) } catch { /* временный файл мог не создаться */ }
    throw error
  }
  return payload
}

export function apply(ctx, config = {}) {
  const root = String(config.root || '/workspace')
  const allowRaw = String(config.allowFile || '/root/.dsh/vision-guard.json')
  const allowFile = path.isAbsolute(allowRaw) ? allowRaw : path.join(root, allowRaw)
  const toolsRaw = Array.isArray(config.tools) && config.tools.length ? config.tools : ['read_image']
  const blocked = new Set(toolsRaw.map((x) => String(x)).filter(Boolean))

  const state = () => {
    const file = readAllowFile(allowFile)
    const tweak = visionTweak(root)
    const enabled = config.enabled !== false && tweak
    const open = !enabled || config.allow === true || file.allow
    return {
      enabled,
      open,
      allow: open,
      tweak,
      source: config.enabled === false ? 'disabled' : !tweak ? 'tweak' : config.allow === true ? 'config' : file.source,
      until: file.until,
      file: allowFile,
      tools: [...blocked],
    }
  }
  const active = () => {
    const s = state()
    return s.enabled && !s.open
  }

  const tools = ctx.tools
  let disposed = false
  if (tools && typeof tools.definitions === 'function') {
    const original = tools.definitions
    const wrapped = function definitions(scope, toolSet) {
      const defs = original.call(this, scope, toolSet)
      if (disposed) return defs
      if (!Array.isArray(defs)) return defs
      if (!active()) return defs
      return defs.filter((def) => !(def && blocked.has(String(def.name))))
    }
    tools.definitions = wrapped
    ctx.effect?.(() => () => {
      disposed = true
      if (tools.definitions === wrapped) tools.definitions = original
    }, '@stratum/vision-guard: tools.definitions')
  }
  if (tools && typeof tools.guard === 'function') {
    const dispose = tools.guard((exec) => {
      if (!active()) return undefined
      if (blocked.has(String(exec?.name))) {
        return 'read_image/vision заблокирован runtime-барьером @stratum/vision-guard: сначала OCR/скрипты (' +
          'node scripts/image-info.mjs --ocr <файл>); allow включает владелец явно'
      }
      if (touchesProtected(exec)) {
        return 'изменение файлов состояния token-tweaks.json/vision-guard.json запрещено runtime-барьером @stratum/vision-guard: allow и галку меняет владелец (UI/файл /root/.dsh)'
      }
      return undefined
    })
    ctx.effect?.(() => () => {
      if (typeof dispose === 'function') dispose()
    }, '@stratum/vision-guard: tools.guard')
  } else if (tools && typeof ctx.on === 'function') {
    // Fallback for a minimal tool service without guard(): deny in pre-execute.
    ctx.on('tools/pre-execute', async (exec, next) => {
      if (active() && blocked.has(String(exec?.name))) {
        return { kind: 'deny', reason: 'read_image/vision заблокирован runtime-барьером @stratum/vision-guard' }
      }
      if (active() && touchesProtected(exec)) {
        return { kind: 'deny', reason: 'изменение файлов состояния token-tweaks.json/vision-guard.json запрещено runtime-барьером @stratum/vision-guard' }
      }
      return next()
    })
  }

  if (typeof ctx.on === 'function') {
    ctx.on('agent/pre-step', async ({ signal }, next) => {
      const decision = await next()
      if (decision?.kind === 'reject' || signal?.aborted) return decision
      if (!active() || !Array.isArray(decision?.messages)) return decision
      const stripped = stripImageBlocks(decision.messages, VISION_NOTE, {
        allowUserImages: config.allowUserImages !== false,
      })
      if (!stripped.removed) return decision
      return { ...decision, messages: stripped.messages }
    }, { prepend: true })
  }

  if (ctx.connection && typeof ctx.connection.fetch?.register === 'function') {
    const stateRoute = {
      path: `${ROUTES}/state`,
      methods: ['GET'],
      requestBody: 'buffered',
      async fetch() {
        const s = state()
        return json({ ok: true, version: VERSION, ...s, active: s.enabled && !s.open })
      },
    }
    const allowRoute = {
      path: `${ROUTES}/allow`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        if (request.headers.get('x-stratum-vision-guard') !== '1') {
          return json({ ok: false, error: 'forbidden' }, 403)
        }
        let body
        try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
        try { writeAllowFile(allowFile, body) } catch (error) { return json({ ok: false, error: error.message }, 400) }
        const s = state()
        return json({ ok: true, version: VERSION, ...s, active: s.enabled && !s.open })
      },
    }
    ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/vision-guard: state')
    ctx.effect?.(() => ctx.connection.fetch.register(allowRoute), '@stratum/vision-guard: allow')
  }

  ctx.logger?.info?.(`@stratum/vision-guard ${VERSION}: ${active() ? 'барьер включён' : 'allow открыт'} (${allowFile})`)
}
