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
// `timer` обязателен: `ctx.setInterval` в `apply` берёт сервис из инжекта, и без него
// `apply` падает с «cannot get property "timer" without inject» — плагин не монтируется
// вообще (ни аудита, ни правил). Именно это случилось 04–05.12: строка была active,
// а обработчики не регистрировались. Регрессия держится тестом host-audit.
export const inject = ['approval', 'permissionPresets', 'tools', 'timer']

/** Package version, repeated in the `plugin-ready` audit record. */
const VERSION = '0.8.3'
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
  // Git: шаги, которые теряют коммиты или переписывают историю в общей ветке.
  // 05.12 именно `git reset --hard origin/main` стёр чужие незапушенные коммиты
  // в /workspace (`docs/incidents.md`), поэтому спрашиваем даже в полном доступе.
  [/\bgit\s+reset\s+--hard\b/i, 'сброс git с потерей локальных коммитов'],
  [/\bgit\s+push\b[^|;&]*\s(-f|--force(-with-lease)?)\b/i, 'принудительная отправка: перезапись истории удалённой ветки'],
  [/\bgit\s+clean\s+-[a-z]*[fd]/i, 'удаление неотслеживаемых файлов'],
  // Ниже — каталог из внешних стражей (CC Safety Net, dsh-clawrouter, ролик
  // Миллер 2026-12-03): то, что запускает чужой код или не отменяется вовсе.
  [/\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z|da|k)?sh\b/i, 'запуск кода из интернета'],
  [/\b(?:ba|z|da)?sh\s+<\(\s*(?:curl|wget)\b|\beval\s+["']?\$\(\s*(?:curl|wget)\b/i, 'запуск кода из интернета'],
  [/\b(?:npm|pnpm|yarn)\s+(?:i|install|ci|add|create|exec|dlx)\b|\bnpx\s+(?:-y\s+|--yes\s+)?[a-z@]/i, 'установка пакета: postinstall чужого кода'],
  [/\brm\s+-[a-z]*r[a-z]*\s+/i, 'рекурсивное удаление файлов'],
  [/(?:^|[;&|]\s*)(?:remove-item|ri|del|erase|rd|rmdir)\b[^;|&\n]*(?:-recurse\b|-rec\b|\/s\b|\s-r\b|\/f\b|\/q\b)/i, 'рекурсивное удаление файлов в Windows'],
  [/\b(?:format-volume|clear-disk|initialize-disk)\b/i, 'форматирование или очистка диска'],
  [/(?:^|[;&|]\s*)(?:stop-computer|restart-computer)\b|(?:^|[;&|]\s*)shutdown(?:\.exe)?\b[^;|&\n]*(?:\/s\b|\/r\b|\/p\b|-s\b|-r\b|-p\b)/i, 'перезагрузка хоста'],
  [/(?:^|[;&|]\s*)(?:stop-service|restart-service|net\s+stop|sc\s+stop)\b|(?:^|[;&|]\s*)set-service\b[^;|&\n]*-status\s+stopped/i, 'остановка или перезапуск службы'],
  [/\b(?:mkfs(?:\.\w+)?|wipefs)\b|\bdd\b[^\n]*\bof=\/dev\//i, 'форматирование или запись на диск'],
  [/\b(?:cat|less|more|head|tail|strings|xxd|od|base64|cp|scp)\b[^\n]*(?:\.env\b|(?:^|\s|\/)secrets\/|id_(?:rsa|ed25519|ecdsa)\b|\.aws\/credentials|\.config\/gh\/hosts\.yml|\.netrc\b)/i, 'чтение файла с секретами'],
  [/\b(?:echo|printf|cat|tee|sed\s+-i|perl\s+-i)[^\n]*(?:\.git\/hooks\/|\.github\/workflows\/)/i, 'подмена git-хука или CI из шелла'],
]

/**
 * Файлы, через которые исполняется чужой код или живут секреты. Правка такого
 * пути инструментом `write`/`edit` идёт мимо правил шелла, поэтому спрашиваем
 * отдельно. Третье поле — «спрашивать в любом режиме»: хуки и секреты важнее
 * удобства, а CI и `.git/config` в полном доступе опаснее, чем в рабочей области.
 */
const PROTECTED = [
  [/(?:^|\/)\.git\/hooks\//i, 'подмена git-хука', true],
  [/(?:^|\/)secrets\//i, 'запись в каталог секретов', true],
  [/(?:^|\/)\.env(?!\.example\b)/i, 'запись в файл с секретами', true],
  [/(?:^|\/)\.ssh\/|id_(?:rsa|ed25519|ecdsa)\b/i, 'запись в SSH-ключи', true],
  [/(?:^|\/)\.github\/workflows\//i, 'правка CI', false],
  [/(?:^|\/)\.git\/config$/i, 'правка git config', false],
  [/(?:^|\/)\.dsh\/plugins-live(?:\/|$)/i, 'правка живого плагина (только скрипт dsh-install-plugins)', true],
  [/(?:^|\/)\.dsh\/profiles(?:\/|$)/i, 'правка профиля DSH с токенами', true],
  [/(?:^|\/)\.dsh\/AGENTS\.md$/i, 'правка глобальных правил DSH', true],
]

/**
 * Чтение файлов, где живут живые токены и ключи (`docs/control-and-safety.md` §27).
 *
 * Повод 2026-12-12: вторая часть присланного PDF советует «заблокировать доступ
 * к системным каталогам ядра и хранилищам ключей», а у нас эта граница держалась
 * только правилом в `AGENTS.md`: `read`/`grep`/`glob` кладут содержимое прямо
 * в контекст и в журнал сессии, и никакой песочницы на чтение нет
 * (`dsh-fs-sandbox` ограничивает только правки). Поэтому путь проверяется
 * до вызова в ЛЮБОМ режиме: чтение токена опасно и в `workspace-write`.
 *
 * Сознательно узко: профиль DSH с токенами, журналы сессий, каталоги секретов,
 * `.env`, SSH-ключи и файлы с учётными данными. Вложения и рабочие файлы
 * (`/root/.dsh/attachments`, `/workspace/docs`) в список не входят — их читают
 * каждый день.
 */
const PROTECTED_READ = [
  [/(?:^|\/)\.dsh\/profiles(?:\/|$)(?!(?:[^/]+\/)*(?:package\.json|pnpm-lock\.yaml)(?:\/|$))/i, 'чтение профиля DSH с токенами'],
  [/(?:^|\/)\.dsh\/(?:sessions|storages)(?:\/|$)/i, 'чтение журналов сессий'],
  [/(?:^|\/)\.dsh\/web-token\b/i, 'чтение токена входа в веб'],
  [/(?:^|\/)secrets(?:\/|$)/i, 'чтение каталога секретов'],
  [/(?:^|\/)\.env(?!\.example\b)/i, 'чтение файла с секретами'],
  [/(?:^|\/)\.ssh(?:\/|$)|(?:^|\/)ops\/ssh(?:\/|$)|id_(?:rsa|ed25519|ecdsa)\b/i, 'чтение SSH-ключей'],
  [/(?:^|\/)\.netrc\b|(?:^|\/)\.config\/gh\/hosts\.yml\b|(?:^|\/)\.aws\/credentials\b/i, 'чтение учётных данных'],
]

/**
 * Чтение через шелл — то, что не закрывает путь в аргументе инструмента.
 * Спрашиваем в любом режиме, но список нарочно узкий: только профиль DSH
 * и приватные ключи. Каталоги секретов и `.env` сюда НЕ входят: ночные
 * регламенты читают `$(cat /run/secrets/…)` внутрь `curl`, и вопрос,
 * который некому нажать, сломал бы их (`docs/control-and-safety.md` §27).
 */
const BASH_SECRET_READS = [
  [/(?:\b(?:cat|less|more|head|tail|strings|xxd|od|base64|cp|scp|grep|awk|sed|cut|tr|python3?|node|get-content|gc|type|findstr|select-string|sls|import-csv|ipcsv)\b|\[(?:system\.)?io\.file\]\s*::\s*read(?:all)?(?:text|lines|bytes|allbase64string))[^\n]*\.dsh\/profiles/i, 'чтение профиля DSH с токенами из шелла'],
  [/(?:\b(?:cat|head|tail|strings|xxd|od|base64|cp|scp|get-content|gc|type|findstr|select-string|sls|import-csv|ipcsv)\b|\[(?:system\.)?io\.file\]\s*::\s*read(?:all)?(?:text|lines|bytes|allbase64string))[^\n]*(?:\/\.ssh\/|ops\/ssh\/|id_(?:rsa|ed25519|ecdsa))/i, 'чтение файла с секретами: приватный ключ из шелла'],
]

/** Шелл читает профиль, но только несекретные манифесты (package.json/pnpm-lock.yaml). */
function profileManifestReadOnly(command) {
  const s = posixPath(String(command || ''))
  if (!/\.dsh\/profiles/i.test(s)) return false
  const files = [...s.matchAll(/\.dsh\/profiles\/[^\s'"`;|&]+/gi)].map((m) => m[0].toLowerCase())
  if (!files.length) return false
  return files.every((f) => /\/(?:package\.json|pnpm-lock\.yaml)$/.test(f))
}

/** Инструменты, чей единственный смысл — вернуть содержимое файла в контекст. */
const READ_TOOLS = new Set(['read', 'grep', 'glob'])

/** Путь, который прочитает инструмент, из его аргументов. */
function readTarget(args) {
  if (args === null || typeof args !== 'object') return undefined
  for (const key of ['path', 'file', 'file_path', 'pattern']) {
    const value = args[key]
    if (typeof value === 'string' && value.length > 0) return value
  }
  return undefined
}

/** Windows-пути приходят с обратными слэшами: все шаблоны выше — POSIX-формы. */
const posixPath = (value) => (typeof value === 'string' ? value.replace(/\\+/g, '/').replace(/\/{2,}/g, '/') : value)

/**
 * Append one JSON line; never throws into the caller.
 * The failure is reported once to the caller so a silent no-op cannot look like
 * a healthy audit: an empty `docs/audit/` must mean "no events", not "broken".
 */
function append(dir, line, onError) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString()
    const file = path.join(dir, `${stamp.slice(0, 7)}.jsonl`)
    fs.appendFileSync(file, `${JSON.stringify({ ts: stamp, ...line })}\n`)
  } catch (error) {
    // Auditing must never break the turn, but it must not vanish either.
    try {
      onError?.(error)
    } catch {
      // ignore
    }
  }
}

/** Short, single-line reason for the audit trail. */
function clean(value, limit = 200) {
  if (typeof value !== 'string') return undefined
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

/**
 * Shapes of secrets worth hiding before a tool result reaches the model and the
 * session journal (`docs/control-and-safety.md` §24).
 *
 * Deliberately generous: a missed token is an incident, while masking an example
 * in documentation costs only the explanatory line at the end of the result.
 * Order matters — the whole PEM block goes first, otherwise the header alone is
 * masked and the key body stays in the clear.
 */
const SECRETS = [
  {
    type: 'private-key',
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{0,8000}?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  { type: 'yandex-oauth', re: /y0__[A-Za-z0-9_-]{16,}/g },
  { type: 'api-key', re: /\bsk-[A-Za-z0-9_-]{16,}/g },
  { type: 'github', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g },
  { type: 'slack', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g },
  // `keep`/`group`: only the value is masked — `?token=` itself is not a secret.
  { type: 'url-token', re: /([?&]token=)([^\s&"'<>\])}]{8,})/g, keep: 1, group: 2 },
  {
    type: 'authorization',
    re: /(Authorization:\s*(?:OAuth|Bearer)\s+)([A-Za-z0-9._~+/=-]{8,})/gi,
    keep: 1,
    group: 2,
  },
]

/** The line the owner sees instead of a silently lost value. */
const SECRET_NOTE = 'в выводе был секрет, значение скрыто'

/** `<redacted:xxxx…:тип>` — enough to recognise the shape, never the value. */
function maskValue(type, value) {
  const head = String(value).replace(/\s+/g, '').slice(0, 4)
  return `<redacted:${head}…:${type}>`
}

/**
 * Replace every known secret shape in one string.
 * Pushes `{ type }` per hit into `hits`; the values never leave this function.
 */
function redactText(text, hits) {
  let out = text
  for (const pattern of SECRETS) {
    out = out.replace(pattern.re, (...parts) => {
      // `String.replace` passes (match, …captures, offset, wholeString) here.
      const captures = parts.slice(1, -2)
      const value = pattern.group === undefined ? parts[0] : captures[pattern.group - 1]
      if (typeof value !== 'string' || value.length === 0) return parts[0]
      hits.push({ type: pattern.type })
      const keep = pattern.keep === undefined ? '' : (captures[pattern.keep - 1] ?? '')
      return `${keep}${maskValue(pattern.type, value)}`
    })
  }
  return out
}

/**
 * Redact one result content array.
 * Returns a new array only when something changed; blocks that are not plain
 * text are passed through untouched, because their payload is not a string.
 */
function redactContent(blocks) {
  if (!Array.isArray(blocks)) return { content: blocks, hits: [] }
  const hits = []
  let changed = false
  const content = blocks.map((block) => {
    if (block === null || typeof block !== 'object') return block
    if (block.type !== 'text' && block.type !== 'reasoning') return block
    if (typeof block.text !== 'string' || block.text.length === 0) return block
    const seen = hits.length
    const text = redactText(block.text, hits)
    if (hits.length === seen) return block
    changed = true
    return { ...block, text }
  })
  if (!changed) return { content: blocks, hits: [] }
  // The owner must know data was withheld: a silent hole is worse than a mask.
  content.push({ type: 'text', text: SECRET_NOTE })
  return { content, hits }
}

export function apply(ctx, config = {}) {
  const dir = typeof config.dir === 'string' && config.dir.length > 0 ? config.dir : DEFAULT_DIR
  const maxLive = Number(config.maxLiveSubagents) > 0 ? Number(config.maxLiveSubagents) : 3
  const idleMs = Number(config.idleRevertMs) > 0 ? Number(config.idleRevertMs) : DEFAULT_IDLE_MS
  const callBudget = Number(config.callBudget) > 0 ? Number(config.callBudget) : DEFAULT_CALL_BUDGET
  const subagentFree = Number(config.subagentFree) > 0 ? Number(config.subagentFree) : 3
  const grantMs = Number(config.subagentGrantMinutes) > 0 ? Number(config.subagentGrantMinutes) * 60_000 : 15 * 60_000

  /** Report the first audit write failure once; silence hides a dead audit. */
  let writeFailed = false
  const onWriteError = (error) => {
    if (writeFailed) return
    writeFailed = true
    ctx.logger?.warn?.(`audit write failed (${dir}): ${error?.message ?? error}`)
  }
  /** Append through the shared failure reporter. */
  /**
   * Append through the shared failure reporter, masking known secret shapes.
   * Аудит лежит в git и в бэкапе, а в `command`/`path` попадает текст команды:
   * `curl -H "Authorization: Bearer …"` без маски оставил бы токен в репозитории
   * (найдено 13.12 в записи от 06.12 — `sk-…` в открытом виде).
   */
  const record = (line) => {
    const hits = []
    const masked = { ...line }
    for (const field of ['command', 'path', 'reason']) {
      if (typeof masked[field] === 'string') masked[field] = redactText(masked[field], hits)
    }
    return append(dir, hits.length > 0 ? { ...masked, masked: hits.length } : masked, onWriteError)
  }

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

  // Core approvals are appended to the session log before the answerer
  // waterfall, including the `never` policy, so observe them on session/event.
  // The `approval/request` hook misses `never` and requests claimed earlier.
  ctx.on('session/event', (session, event) => {
    try {
      if (event?.type === 'approval/asked') {
        record({
          kind: 'approval-asked',
          session: session?.header?.id,
          callId: event.data?.callId,
          tool: event.data?.toolName,
          preset: presetOf(session),
          reason: clean(event.data?.reason),
        })
      } else if (event?.type === 'approval/decided') {
        record({
          kind: 'approval-decided',
          session: session?.header?.id,
          id: event.data?.id,
          outcome: event.data?.outcome,
        })
      }
    } catch {
      // ignore
    }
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
            record({ kind: 'call-budget-denied', session: sessionId, used })
            return { kind: 'deny', reason: 'call budget refused' }
          }
          record({ kind: 'call-budget-granted', session: sessionId, used })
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
              record({ kind: 'subagent-budget-denied', session: sessionId, live: count })
              return { kind: 'deny', reason: 'subagent budget refused' }
            }
            grants.set(sessionId, now + grantMs)
            record({ kind: 'subagent-budget-granted', session: sessionId, live: count, grantMinutes: Math.round(grantMs / 60000) })
          }
        }
      }
      // Файлы, через которые исполняется чужой код: `write`/`edit` идут мимо
      // правил шелла, поэтому такой путь — отдельный вопрос.
      const toolName = exec?.name
      if (toolName === 'write' || toolName === 'edit') {
        const target = exec?.arguments?.file ?? exec?.arguments?.file_path
        if (typeof target === 'string' && target.length > 0) {
          const presetNow = presetOf(exec.agent?.session)
          const hit = PROTECTED.find(
            ([pattern, , always]) => pattern.test(posixPath(target)) && (always === true || FULL_ACCESS.has(presetNow)),
          )
          if (hit !== undefined) {
            const verdict = await ctx.approval.request({
              agent: exec.agent,
              toolName,
              callId: exec.callId,
              signal: exec.signal,
              reason: `protected path: ${hit[1]} — ${clean(target, 160)}`,
            })
            if (verdict !== 'allowed-once') {
              record({ kind: 'protected-denied', session: sessionOf(exec.agent), path: clean(target, 160) })
              return { kind: 'deny', reason: `protected path refused: ${hit[1]}` }
            }
            record({ kind: 'protected-allowed', session: sessionOf(exec.agent), path: clean(target, 160) })
          }
        }
      }

      // Чтение файлов с токенами: `read`/`grep`/`glob` кладут содержимое прямо
      // в контекст и в журнал сессии, а песочница чтение не ограничивает.
      if (READ_TOOLS.has(toolName)) {
        const target = readTarget(exec?.arguments)
        if (target !== undefined) {
          const hit = PROTECTED_READ.find(([pattern]) => pattern.test(posixPath(target)))
          if (hit !== undefined) {
            const verdict = await ctx.approval.request({
              agent: exec.agent,
              toolName,
              callId: exec.callId,
              signal: exec.signal,
              reason: `protected read: ${hit[1]} — ${clean(target, 160)}`,
            })
            if (verdict !== 'allowed-once') {
              record({ kind: 'protected-read-denied', session: sessionOf(exec.agent), tool: toolName, path: clean(target, 160) })
              return { kind: 'deny', reason: `protected read refused: ${hit[1]}` }
            }
            record({ kind: 'protected-read-allowed', session: sessionOf(exec.agent), tool: toolName, path: clean(target, 160) })
          }
        }
      }

      const name = exec?.name
      const args = exec?.arguments
      if (name !== 'bash' || args === null || typeof args !== 'object') return next()
      const command = typeof args.command === 'string' ? args.command : ''
      if (command.length === 0) return next()

      // Шелл поверх пути инструмента: профиль и приватные ключи — в любом режиме.
      const shellHit = profileManifestReadOnly(command) ? undefined : BASH_SECRET_READS.find(([pattern]) => pattern.test(posixPath(command)))
      if (shellHit !== undefined) {
        const verdict = await ctx.approval.request({
          agent: exec.agent,
          toolName: name,
          callId: exec.callId,
          signal: exec.signal,
          reason: `protected read: ${shellHit[1]} — ${clean(command, 160)}`,
        })
        if (verdict !== 'allowed-once') {
          record({ kind: 'protected-read-denied', session: sessionOf(exec.agent), tool: 'bash', path: clean(command, 160) })
          return { kind: 'deny', reason: `protected read refused: ${shellHit[1]}` }
        }
        record({ kind: 'protected-read-allowed', session: sessionOf(exec.agent), tool: 'bash', path: clean(command, 160) })
      }

      const session = exec.agent?.session
      const preset = presetOf(session)
      if (preset === undefined || !FULL_ACCESS.has(preset)) return next()

      // Уже спросили шелл-правилом выше — второй карточки за ту же команду не надо.
      const hit = IRREVERSIBLE.find(
        ([pattern, reason]) => pattern.test(posixPath(command)) && !(shellHit !== undefined && reason.startsWith('чтение файла с секретами')),
      )
      if (hit === undefined) return next()

      const outcome = await ctx.approval.request({
        agent: exec.agent,
        toolName: name,
        callId: exec.callId,
        signal: exec.signal,
        reason: `irreversible step under full access: ${hit[1]} — ${clean(command, 160)}`,
      })
      if (outcome === 'allowed-once') {
        record({ kind: 'irreversible-allowed', session: sessionOf(exec.agent), command: clean(command, 160) })
        return next()
      }
      record({ kind: 'irreversible-denied', session: sessionOf(exec.agent), command: clean(command, 160), outcome })
      return { kind: 'deny', reason: `irreversible step refused: ${hit[1]}` }
    } catch {
      return next()
    }
  })

  // Secret guard: mask live tokens in tool results before the model and the
  // session journal see them (`docs/control-and-safety.md` §24).
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    try {
      // A `value` decision is canonical data, not text: leave it alone.
      if (decision?.kind !== 'accept' || decision.value !== undefined) return decision
      const { content, hits } = redactContent(decision.content ?? result?.content)
      if (hits.length === 0) return decision
      record({
        kind: 'secret-redacted',
        session: sessionOf(exec?.agent),
        tool: exec?.name,
        count: hits.length,
        patterns: [...new Set(hits.map((hit) => hit.type))],
      })
      return { ...decision, content }
    } catch {
      // A guard that breaks the turn is worse than the leak it prevents.
      return decision
    }
  })

  ctx.on('subagent/start', (info) => {
    try {
      const parent = info?.parentSessionId
      const count = (live.get(parent) ?? 0) + 1
      live.set(parent, count)
      record({
        kind: 'subagent-start',
        session: parent,
        child: info?.id,
        provider: info?.provider,
        live: count,
        overBudget: count > maxLive,
      })
      if (count > maxLive) {
        record({ kind: 'budget-note', session: parent, live: count, maxLive })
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
      record({ kind: 'subagent-end', session: parent, child: info?.id, live: count })
    } catch {
      // ignore
    }
  })

  for (const event of ['job/registered', 'job/settled']) {
    ctx.on(event, (data) => {
      try {
        record({ kind: event, session: data?.owner, job: data?.jobId, jobKind: data?.kind, label: data?.label })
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
        record({ kind: 'idle-revert', session: id, idleMs })
        entry.last = now
      } catch {
        // ignore
      }
    }
  }, 60_000)

  // Proof of life: one record on mount, so `docs/audit/<month>.jsonl` appearing
  // (or missing) answers "is the host half running?" without a restart or a tool.
  record({
    kind: 'plugin-ready',
    version: VERSION,
    dir,
    idleRevertMs: idleMs,
    callBudget,
    subagentFree,
    maxLiveSubagents: maxLive,
  })
}
