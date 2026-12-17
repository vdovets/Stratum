/**
 * Token-tweaks: live on/off switches for token economy.
 * - earlyCompaction: compaction thresholdRatio 0.4 / retainRatio 0.06 (base 0.6 / 0.1)
 * - shortPruner: tool-result pruner 4096 chars (head 2048 / tail 512)
 * - deferSkill / deferSubagentFork / deferSubagent / deferWorkflow:
 *   read by @stratum/deferred-tools on the first step of a new session.
 * Settings live in <root>/var/token-tweaks.json; compaction/pruner apply live,
 * hot-list applies to new sessions (prefix cache protection).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { AI_DEFAULTS, AI_CATALOG, AI_TASK_KEY, AI_TIMEOUT_MS, runLocalAiTask } from './ai.mjs'

export const name = 'stratum-token-tweaks'
export const inject = ['connection']
export const VERSION = '0.2.5'
const ROUTES = '/api/stratum-token-tweaks'

export const DEFAULTS = {
  ...AI_DEFAULTS,
  earlyCompaction: true,
  shortPruner: true,
  deferSkill: true,
  deferSubagentFork: true,
  deferSubagent: false,
  deferWorkflow: false,
  autoContinue: true,
  visionGuard: true,
  stepNoAiSummary: true,
}

export const CATALOG = [
  { key: 'earlyCompaction', group: 'economy', title: 'Ранняя компакция', note: 'Порог 0.4 / хвост 0.06 вместо 0.6 / 0.1 — применяется сразу.' },
  { key: 'shortPruner', group: 'economy', title: 'Короткая обрезка выводов', note: 'Прунер режет результат инструмента до 4096 символов (head 2048 / tail 512).' },
  { key: 'deferSkill', group: 'economy', title: 'Скрывать skill за tool_search', note: 'Экономит ~0.1k токенов схемы; применится в новой сессии.' },
  { key: 'deferSubagentFork', group: 'economy', title: 'Скрывать subagent_fork за tool_search', note: 'Экономит ~0.4k токенов схемы; применится в новой сессии.' },
  { key: 'deferSubagent', group: 'economy', title: 'Скрывать subagent за tool_search', note: 'Экономит ~0.5k токенов схемы; применится в новой сессии.' },
  { key: 'deferWorkflow', group: 'economy', title: 'Скрывать workflow за tool_search', note: 'Экономит ~0.8k токенов схемы; применится в новой сессии.' },
  { key: 'autoContinue', group: 'economy', title: 'Тихие рестарты и разрывы', note: 'Автодосылка после рестарта и автопереподключение после разрыва закрываются сами, без внимания человека. Снимите галку, чтобы не досылать промт после рестарта и показывать чип связи при разрыве.' },
  { key: 'stepNoAiSummary', group: 'economy', title: 'Итог шага «Без ИИ»', note: 'В каждом шаге напоминать: в плане — пункт про анализ без ИИ, в ответе — строка «Без ИИ: …» (что сделано без ИИ / что можно было скриптом); читает @stratum/no-ai-window, действует со следующего шага.' },
  { key: 'visionGuard', group: 'economy', title: 'Барьер vision (read_image)', note: 'Скрывает read_image и заменяет новые image-блоки (до записи в журнал) на текст «сначала OCR/скрипты»; история не переписывается. Снимите галку — vision/read_image разрешены; читает @stratum/vision-guard, действует со следующего шага.' },
  ...AI_CATALOG,
]

export function readSettings(root = process.cwd()) {
  const out = { ...DEFAULTS }
  try {
    const j = JSON.parse(readFileSync(join(root, 'var', 'token-tweaks.json'), 'utf8'))
    for (const key of Object.keys(DEFAULTS)) if (typeof j[key] === 'boolean') out[key] = j[key]
  } catch { /* defaults */ }
  return out
}

export function writeSettings(root, patch) {
  const next = { ...readSettings(root), ...patch }
  const path = join(root, 'var', 'token-tweaks.json')
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(next, null, 2) + '\n')
  return next
}

/** Apply live settings to already-mounted services (best-effort, reversible). */
export function applyServices(compaction, pruner, base, settings) {
  const applied = { compaction: false, pruner: false }
  if (compaction && base.compaction) {
    const next = { ...base.compaction }
    if (settings.earlyCompaction) { next.thresholdRatio = 0.4; next.retainRatio = 0.06 }
    try { compaction.config = Object.freeze(next); applied.compaction = true } catch { /* service immutable */ }
  }
  if (pruner && base.pruner) {
    const next = { ...base.pruner }
    if (settings.shortPruner) { next.thresholdChars = 4096; next.headChars = 2048; next.tailChars = 512 }
    try { pruner.config = Object.freeze(next); applied.pruner = true } catch { /* service immutable */ }
  }
  return applied
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const compaction = ctx.get ? ctx.get('compaction') : ctx.compaction
  const pruner = ctx.get ? ctx.get('toolResultPruner') : ctx.toolResultPruner
  const base = {
    compaction: compaction && compaction.config ? { ...compaction.config } : null,
    pruner: pruner && pruner.config ? { ...pruner.config } : null,
  }
  const refresh = () => {
    const settings = readSettings(root)
    applyServices(compaction, pruner, base, settings)
    return settings
  }
  refresh()
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/token-tweaks: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const lastAiPath = join(root, 'var', 'local-ai-last.json')
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      let lastAi = null
      try { lastAi = existsSync(lastAiPath) ? JSON.parse(readFileSync(lastAiPath, 'utf8')) : null } catch { /* необязательно */ }
      return json({ ok: true, version: VERSION, settings: readSettings(root), catalog: CATALOG, live: { compaction: Boolean(compaction), pruner: Boolean(pruner) }, lastAi })
    },
  }
  const setRoute = {
    path: `${ROUTES}/set`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      const key = String(body?.key || '')
      if (!Object.hasOwn(DEFAULTS, key) || typeof body?.value !== 'boolean') return json({ ok: false, error: 'bad-key-or-value' }, 400)
      const settings = writeSettings(root, { [key]: body.value })
      const applied = applyServices(compaction, pruner, base, settings)
      return json({ ok: true, version: VERSION, settings, catalog: CATALOG, applied })
    },
  }
  const aiRoute = {
    path: `${ROUTES}/ai/run`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body; try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      const task = String(body?.task || '')
      if (!Object.hasOwn(AI_TASK_KEY, task)) return json({ ok: false, error: 'bad-task' }, 400)
      const input = String(body?.input || '').slice(0, 8000)
      const settings = readSettings(root)
      const result = await runLocalAiTask({ task, input, settings, timeoutMs: Number(config.aiTimeoutMs) || AI_TIMEOUT_MS })
      const payload = { ok: true, version: VERSION, result, at: new Date().toISOString() }
      try {
        mkdirSync(dirname(lastAiPath), { recursive: true })
        writeFileSync(lastAiPath, JSON.stringify(payload, null, 2) + '\n')
      } catch { /* необязательно */ }
      return json(payload)
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/token-tweaks: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(setRoute), '@stratum/token-tweaks: переключение')
  ctx.effect?.(() => ctx.connection.fetch.register(aiRoute), '@stratum/token-tweaks: ИИ-задача')
  ctx.logger?.info?.(`@stratum/token-tweaks ${VERSION}: настройки ${existsSync(join(root, 'var', 'token-tweaks.json')) ? 'из файла' : 'по умолчанию'}`)
}
