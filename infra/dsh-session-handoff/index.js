/**
 * Session handoff: deterministic handoff file + prompt pointer for a fresh session.
 * No model calls; reads the latest session log (zstd JSONL), writes a <=40-line
 * handoff into <root>/inbox and returns the prompt to start a new session.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import zlib from 'node:zlib'

export const name = 'stratum-session-handoff'
export const inject = ['connection']
export const VERSION = '0.2.7'
export const HANDOFF_AI_TIMEOUT_MS = 12000
export const HANDOFF_AI_NUM_PREDICT = 80
export const FRESH_PROMPT_TOKENS = 26000
export const DEFAULT_CONTEXT_WINDOW = 1048576
export const CONTEXT_PCT_LIMIT = 65
export const REQUESTS_LIMIT = 25
export const PRESSURE_LIMIT = 80000
export const SAVINGS_LIMIT = 60000
export const CONTEXT_NUDGE_PCT = 50
export const LARGE_WINDOW_MIN = 500000
export const LARGE_WINDOW_NUDGE_TOKENS = 250000
export const LARGE_WINDOW_TIME_TOKENS = 400000
const ROUTES = '/api/stratum-session-handoff'
const SESSION_ID_RE = /^[A-Za-z0-9_-]{3,}$/

function findLogs(dir, needle, out = []) {
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) findLogs(p, needle, out)
    else if ((!needle || p.includes(needle)) && /session\.v4\.jsonl\.zstd$|\.jsonl\.zstd$/.test(e.name)) out.push(p)
  }
  return out
}

export function newestLog(sessionsDir) {
  const out = findLogs(sessionsDir, '')
  return out.map((p) => ({ p, m: statSync(p).mtimeMs })).sort((a, b) => b.m - a.m)[0]?.p || ''
}

function readLog(file) {
  const buf = readFileSync(file)
  const text = /\.zstd$/.test(file) ? zlib.zstdDecompressSync(buf).toString('utf8') : buf.toString('utf8')
  return text.split('\n').filter(Boolean)
}

function messageText(ev) {
  const content = ev?.data?.content ?? ev?.data?.message?.content ?? ev?.data?.message?.blocks ?? ev?.content ?? []
  if (typeof content === 'string') return content
  return (Array.isArray(content) ? content : []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n')
}

function short(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function round1(n) { return Math.round(n * 10) / 10 }

export function sessionBudget({ usage = null, contextWindow = DEFAULT_CONTEXT_WINDOW, requests = 0, turns = 0, steps = 0, compactions = 0 } = {}) {
  const cw = Number(contextWindow) > 0 ? Number(contextWindow) : DEFAULT_CONTEXT_WINDOW
  const input = num(usage?.inputTokens)
  const cacheRead = num(usage?.cacheReadTokens)
  const cacheWrite = num(usage?.cacheWriteTokens)
  const pressure = input + cacheRead + cacheWrite
  const rawPct = cw > 0 ? (pressure / cw) * 100 : 0
  const savingsPerStep = Math.max(0, pressure - FRESH_PROMPT_TOKENS)
  const savingsNext5 = savingsPerStep * 5
  const largeWindow = cw >= LARGE_WINDOW_MIN
  const contextTime = rawPct >= CONTEXT_PCT_LIMIT || (largeWindow && pressure >= LARGE_WINDOW_TIME_TOKENS)
  const compacted = Number(compactions) > 0
  const requestsTime = Number(requests) >= REQUESTS_LIMIT && (pressure >= PRESSURE_LIMIT || compacted)
  const savingsWorth = savingsPerStep >= SAVINGS_LIMIT
  const reminder = rawPct >= CONTEXT_PCT_LIMIT || contextTime || compacted || requestsTime || savingsWorth
  const nudge = rawPct >= CONTEXT_NUDGE_PCT || (largeWindow && pressure >= LARGE_WINDOW_NUDGE_TOKENS)
  const verdict = contextTime || compacted || requestsTime ? 'time' : nudge ? 'nudge' : savingsWorth ? 'savings' : 'ok'
  const reason = contextTime
    ? (rawPct >= CONTEXT_PCT_LIMIT ? 'context' : 'window-tokens')
    : compacted ? 'compacted'
      : requestsTime ? 'requests'
        : nudge ? (rawPct >= CONTEXT_NUDGE_PCT ? 'context-nudge' : 'window-tokens-nudge')
          : savingsWorth ? 'savings' : ''
  const thresholdPct = largeWindow
    ? Math.min(CONTEXT_PCT_LIMIT, Math.round((LARGE_WINDOW_TIME_TOKENS / cw) * 100))
    : CONTEXT_PCT_LIMIT
  return {
    pressure,
    contextWindow: cw,
    contextPct: round1(rawPct),
    cachePct: pressure > 0 ? round1((cacheRead / pressure) * 100) : 0,
    savingsPerStep,
    savingsNext5,
    reminder,
    nudge,
    verdict,
    reason,
    compacted,
    compactions: Number(compactions) || 0,
    turns: Number(turns) || 0,
    steps: Number(steps) || 0,
    thresholdPct,
    largeWindowTimeTokens: LARGE_WINDOW_TIME_TOKENS,
  }
}

export function summarizeSession(file) {
  const users = []
  const assistants = []
  let requests = 0
  let title = ''
  let usage = null
  let contextWindow = DEFAULT_CONTEXT_WINDOW
  let cwd = ''
  let turns = 0
  let steps = 0
  let compactions = 0
  for (const line of readLog(file)) {
    let ev; try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'session' && ev.cwd) cwd = String(ev.cwd)
    if (ev.type === 'request/header') requests += 1
    if (ev.type === 'turn/start') turns += 1
    if (ev.type === 'request/context') {
      const cw = Number(ev.data?.contextWindow)
      if (cw > 0) contextWindow = cw
    }
    if (ev.type === 'user/message') {
      const kind = String(ev.source?.kind || ev.data?.source?.kind || '')
      if (kind === 'compact-checkpoint') compactions += 1
      if (kind === '' || kind === 'user') {
        const t = messageText(ev).trim()
        if (t) users.push(t)
        if (t && !title) title = short(t, 72)
      }
    }
    if (ev.type === 'assistant/message') {
      const t = messageText(ev).trim()
      if (t) assistants.push(t)
      if (ev.data?.usage && typeof ev.data.usage === 'object') { usage = ev.data.usage; steps += 1 }
    }
    if (ev.type === 'session/title' || ev.type === 'title/set') {
      const t = ev.data?.title || ev.data?.text || ''
      if (t) title = short(t, 72)
    }
  }
  const budget = sessionBudget({ usage, contextWindow, requests, turns, steps, compactions })
  return { title, users, assistants, requests, messages: users.length, turns, steps, compactions, compacted: budget.compacted, usage, cwd, ...budget }
}

export function openDebts(root) {
  try {
    return readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
      .split('\n').filter((l) => /^\s*-\s*\[ \]/.test(l)).slice(-4).map((l) => short(l, 180))
  } catch { return [] }
}

function isShortContinuation(text) {
  return /^(?:продолж(?:ай|ить|аем)|да|ок|окей|хорошо|делаем|давай|поехали|continue|go|yes|ok)(?:[\s!.,…-]*)$/i.test(String(text || '').trim())
}

function lastMeaningfulUser(users) {
  const arr = Array.isArray(users) ? users : []
  for (let i = arr.length - 1; i >= 0; i -= 1) {
    const text = String(arr[i] || '').trim()
    if (text && !isShortContinuation(text)) return text
  }
  return String(arr[arr.length - 1] || '')
}

function extractExplicitNext(assistant) {
  const raw = String(assistant || '').split(/\r?\n/)
  const withSep = /^(?:следующий\s+шаг|next\s+step|todo|дальше|далее|что\s+дальше|осталось|остаётся)\s*[:—–-]\s*(.*)$/i
  const only = /^(?:следующий\s+шаг|next\s+step|todo|дальше|далее|что\s+дальше|осталось|остаётся)$/i
  const listFree = (s) => s.replace(/^\s*(?:[-*•>]+\s*)+/, '').replace(/^\s*\d+[.)]\s+/, '').replace(/^\s*[^\p{L}\p{N}]+/u, '')
  const clean = (s) => listFree(s).replace(/\*\*|__/g, '').trim()
  const following = (i) => {
    for (let j = i + 1; j < raw.length; j += 1) {
      if (/^\s*#{1,6}\s/.test(raw[j])) break
      if (/^\s*(?:[-*•>]+\s*|\d+[.)]\s+)?(?:\*\*|__)[^*_]+:(?:\*\*|__)/.test(raw[j])) break
      const text = clean(raw[j])
      if (text) return text
    }
    return ''
  }
  for (let i = raw.length - 1; i >= 0; i -= 1) {
    const pre = raw[i].replace(/^\s*(?:[-*•>]+\s*)+/, '').replace(/^\s*\d+[.)]\s+/, '')
    const isHeading = /^\s*#{1,6}\s/.test(raw[i])
    const isBold = /^\s*[^\p{L}\p{N}]{0,12}(?:\*\*|__)/u.test(pre)
    const line = clean(raw[i].replace(/^\s*#{1,6}\s+/, ''))
    if (!line) continue
    const m = withSep.exec(line)
    if (m) {
      if (m[1] && m[1].trim()) return m[1].trim()
      const text = following(i)
      if (text) return text
      continue
    }
    if ((isHeading || isBold) && only.test(line)) {
      const text = following(i)
      if (text) return text
    }
  }
  return ''
}

/** «Следующий шаг» handoff: явный next, затем явная метка в ответе, затем цель сессии — не старый долг ledger. */
export function deriveNextStep({ lastUser = '', lastAssistant = '', next = '' } = {}) {
  if (String(next || '').trim()) return oneLine(next, 220)
  const explicit = extractExplicitNext(lastAssistant)
  if (explicit) return oneLine(explicit, 220)
  const goal = oneLine(lastUser, 160)
  return goal ? `Продолжить по цели сессии: ${goal}` : 'Продолжить с последнего шага; проверить свежие файлы.'
}

export function errText(e) {
  try { return String(e && typeof e === 'object' ? (e.message ?? e.code ?? 'error') : e) } catch { return 'error' }
}

function readLocalAiSettings(root) {
  const out = { localAiEnabled: true, localAiHandoff: false }
  try {
    const j = JSON.parse(readFileSync(join(root, 'var', 'token-tweaks.json'), 'utf8'))
    if (typeof j.localAiEnabled === 'boolean') out.localAiEnabled = j.localAiEnabled
    if (typeof j.localAiHandoff === 'boolean') out.localAiHandoff = j.localAiHandoff
  } catch { /* defaults: handoff AI выключен */ }
  return out
}

export async function polishHandoff(root, user, assistant, { timeoutMs = HANDOFF_AI_TIMEOUT_MS, url = process.env.OLLAMA_URL || 'http://172.20.0.1:11434', fetchImpl = fetch, force = false } = {}) {
  const settings = readLocalAiSettings(root)
  if (!force && (!settings.localAiEnabled || !settings.localAiHandoff)) return { ok: false, reason: 'disabled-by-toggle' }
  if (!String(user || assistant || '').trim()) return { ok: false, reason: 'empty' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(100, Number(timeoutMs) || HANDOFF_AI_TIMEOUT_MS))
  try {
    const res = await fetchImpl(String(url).replace(/\/$/, '') + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.LOCAL_AI_MODEL || 'qwen2.5:1.5b-instruct',
        stream: false,
        options: { num_predict: HANDOFF_AI_NUM_PREDICT, temperature: 0.2 },
        messages: [
          { role: 'system', content: 'Ты — краткий помощник по передаче работы. Верни 2–3 предложения по-русски, только факты из текста, без выдумок.' },
          { role: 'user', content: 'Прошлая просьба: ' + short(user, 1200) + '\nОтвет: ' + short(assistant, 1600) + '\nСократи для новой сессии.' },
        ],
      }),
    })
    if (!res.ok) throw new Error('ollama HTTP ' + res.status)
    const j = await res.json()
    const text = short(j?.message?.content, 500)
    if (!text) throw new Error('empty answer')
    return { ok: true, text }
  } catch (e) {
    return { ok: false, reason: 'ollama:' + errText(e).slice(0, 140) }
  } finally { clearTimeout(timer) }
}

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' }

export function slugifyTopic(text) {
  const s = String(text || '').toLowerCase().split('').map((ch) => (TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch)).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '')
  return s || 'handoff'
}

function oneLine(value, max) {
  return short(String(value || '').replace(/\s+/g, ' ').replace(/^#+\s*/g, ''), max)
}

function readBranch(root) {
  try {
    const head = readFileSync(join(root, '.git', 'HEAD'), 'utf8').trim()
    const m = /^ref: refs\/heads\/(.+)$/.exec(head)
    if (m) return m[1]
    return head ? head.slice(0, 12) : 'не указана'
  } catch { return 'не указана' }
}

function relInside(root, value) {
  const p = String(value || '')
  if (!p) return ''
  const base = String(root).replace(/\/+$/, '')
  if (p === base) return '.'
  if (p.startsWith(base + '/')) return p.slice(base.length + 1)
  return p
}

function nextCardPath(root, slug, date) {
  for (let n = 1; n < 100; n += 1) {
    const name = n === 1 ? `${date}-${slug}.md` : `${date}-${slug}-${n}.md`
    const rel = `docs/sessions/${name}`
    if (!existsSync(join(root, rel))) return rel
  }
  return `docs/sessions/${date}-${slug}-${Date.now()}.md`
}

/** Разбор карточки-handoff обратно в состояние (тест восстановления по файлу). */
export function parseHandoffCard(text) {
  const src = String(text || '')
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(src)?.[1] || ''
  const field = (name) => {
    const m = new RegExp(`^${name}:\\s*(.*)$`, 'm').exec(head)
    return m ? m[1].trim() : ''
  }
  const section = (name) => {
    const m = new RegExp(`^##\\s+${name}\\s*$`, 'm').exec(src)
    if (!m) return ''
    const after = src.slice(m.index + m[0].length)
    const next = after.search(/^##\s+/m)
    return (next >= 0 ? after.slice(0, next) : after).trim()
  }
  const plain = (/^Простыми словами:\s*(.+)$/m.exec(src) || [])[1] || ''
  return {
    topic: field('topic'), branch: field('branch'), worktree: field('worktree'), pr: field('pr'),
    date: field('date'), status: field('status'), state: field('state'),
    goal: section('Цель и контракт'), done: section('Сделано'), next: section('Следующий шаг'),
    notTouch: section('Не трогать'), checks: section('Проверки'), diff: section('Дифф'),
    doubts: section('Сомнения'), publication: section('Публикация'), plain,
  }
}

export function readHandoff({ root = process.cwd(), path: rel = '' } = {}) {
  const path = String(rel || '')
  if (!/^(docs\/sessions|inbox)\/[A-Za-z0-9_./-]+\.md$/.test(path) || path.includes('..')) throw new Error('bad-handoff-path')
  const text = readFileSync(join(root, path), 'utf8')
  return { path, ...parseHandoffCard(text), prompt: `Прочитай файл ${path} и продолжай` }
}

export function buildSessionHandoff({ root = process.cwd(), topic = 'handoff', goal = '', done = '', next = '', notTouch = '', branch = '', pr = 'нет', worktree = '.', checks = '', diff = '', doubts = '', plain = '', debts = [], selfPath = '', date = new Date().toISOString().slice(0, 10) } = {}) {
  const topicLabel = oneLine(topic || 'handoff', 80)
  const branchLabel = oneLine(branch || 'не указана', 100)
  const worktreeLabel = oneLine(worktree || '.', 120)
  const prLabel = oneLine(pr || 'нет', 60)
  const debtLine = debts.length
    ? `- перенесён: открытые долги — ${selfPath || 'docs/sessions/active.md'}`
    : `- нет; проверено: агент ${date}, handoff создан автоматически`
  const lines = [
    '---',
    `topic: ${topicLabel}`,
    `branch: ${branchLabel}`,
    `worktree: ${worktreeLabel}`,
    `pr: ${prLabel}`,
    'status: handoff',
    'state: ready',
    `last-touched: ${date}`,
    `date: ${date}`,
    'guards: не запускались',
    'приёмка: 0 вопросов — handoff для продолжения',
    'долгов заведено: 0 / в очередь: 0',
    '---',
    `# Handoff: ${topicLabel}`,
    '## Цель и контракт',
    `${oneLine(goal || 'Продолжить работу по сессии', 280)} Контракт: короткий handoff ≤40 строк.`,
    '## Сделано',
    oneLine(done || 'нет записанного ответа', 360),
    '## Ветка/PR',
    `Ветка: ${branchLabel}; PR: ${prLabel}`,
    '## Следующий шаг',
    oneLine(next || 'Продолжить с последнего шага; проверить свежие файлы и долги.', 220),
    '## Не трогать',
    oneLine(notTouch || 'Не менять набор инструментов/правил посреди сессии; не выводить секреты; не трогать чужие сессии, DSH 0.3 и расписание.', 220),
    '## Проверки',
    oneLine(checks || 'не запускались в этой сессии — запустить проверки перед продолжением', 180),
    '## Дифф',
    oneLine(diff || 'см. ветку/PR; изменения до момента handoff', 160),
    '## Сомнения',
    oneLine(doubts || 'нет записанных сомнений', 180),
    '## Публикация',
    'нет',
    '## Долги',
    debtLine,
    `Простыми словами: ${oneLine(plain || `Передача сессии «${topicLabel}»; следующий шаг — ${next || 'продолжить работу'}.`, 220)}`,
    'Без ИИ: handoff собран скриптом из журнала сессии; ИИ — только если включена галка localAiHandoff.',
  ]
  return lines.join('\n')
}

export async function makeHandoff({ root = process.cwd(), sessionsDir = '/root/.dsh/sessions', sessionId = '', now = new Date(), localAi = undefined, ollamaUrl = undefined, localAiTimeoutMs = HANDOFF_AI_TIMEOUT_MS, localAiFetch = fetch, target = 'docs', topic = '', goal = '', next = '', notTouch = '', branch = '', pr = '', worktree = '', checks = '', diff = '', doubts = '', plain = '' } = {}) {
  if (sessionId && !SESSION_ID_RE.test(sessionId)) throw new Error('bad-session')
  const file = sessionId ? findLogs(sessionsDir, sessionId)[0] || '' : newestLog(sessionsDir)
  if (!file) throw new Error('session-log-not-found')
  const s = summarizeSession(file)
  const lastUser = short(lastMeaningfulUser(s.users), 600)
  const rawAssistant = String(s.assistants[s.assistants.length - 1] || '')
  let lastAssistant = short(rawAssistant, 1200)
  const debts = openDebts(root)
  let ai = { used: false, fallback: true, reason: 'disabled-by-option' }
  if (localAi !== false) {
    const polished = await polishHandoff(root, lastUser, lastAssistant, { timeoutMs: localAiTimeoutMs, url: ollamaUrl, fetchImpl: localAiFetch, force: localAi === true })
    if (polished.ok) { lastAssistant = polished.text; ai = { used: true, fallback: false } }
    else ai = { used: false, fallback: true, reason: polished.reason }
  }
  const date = now.toISOString().slice(0, 10)
  const stamp = now.toISOString().replace(/[:.]/g, '').slice(0, 15)
  const nextText = deriveNextStep({ lastUser, lastAssistant: rawAssistant, next })
  if (target === 'inbox') {
    const rel = `inbox/handoff-${stamp}.md`
    const lines = [
      '---',
      `topic: ${s.title || 'Передача сессии'}`,
      `date: ${date}`,
      `fromSession: ${sessionId || 'newest'}`,
      '---',
      '# Передача сессии',
      '',
      '## Последняя просьба',
      lastUser || '(не найдена)',
      '',
      '## Что сделано',
      lastAssistant || '(нет ответа ассистента)',
      '',
      '## Открытые долги',
      ...(debts.length ? debts : ['- нет записанных открытых долгов']),
      '',
      '## Дальше',
      nextText,
      'Продолжи с этого места; не тащи старый контекст. 1 вопрос = 1–3 шага;',
      'механику — скриптом, итог — файлом. Проверь свежие файлы и долги.',
      '',
    ]
    const out = lines.slice(0, 40).join('\n')
    const abs = join(root, rel)
    mkdirSync(join(root, 'inbox'), { recursive: true })
    writeFileSync(abs, out)
    return { path: rel, abs, summary: { title: s.title, messages: s.messages, requests: s.requests }, prompt: `Прочитай ${abs} и продолжай`, lines: out.split('\n').length, localAi: ai, target: 'inbox' }
  }
  const topicText = topic || s.title || 'handoff'
  const slug = slugifyTopic(topicText)
  const rel = nextCardPath(root, slug, date)
  const debtCountText = debts.length ? `открытые долги (${debts.length}): ${debts[0].replace(/^\s*-\s*\[ \]\s*/, '')}` : ''
  const out = buildSessionHandoff({
    root, topic: topicText, goal: goal || lastUser || 'Продолжить работу по сессии', done: lastAssistant || 'нет записанного ответа',
    next: nextText, notTouch,
    branch: branch || readBranch(root), pr: pr || 'нет', worktree: worktree || relInside(root, s.cwd) || '.',
    checks, diff, doubts: doubts || debtCountText, plain, debts, selfPath: rel, date,
  })
  const abs = join(root, rel)
  mkdirSync(join(root, 'docs', 'sessions'), { recursive: true })
  writeFileSync(abs, out + '\n')
  return {
    path: rel, abs, summary: { title: s.title, messages: s.messages, requests: s.requests, turns: s.turns, steps: s.steps, compactions: s.compactions, pressure: s.pressure, contextPct: s.contextPct },
    prompt: `Прочитай файл ${rel} и продолжай`, lines: out.split('\n').length, localAi: ai, target: 'docs',
    restored: parseHandoffCard(out),
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const root = String(config.root || process.cwd())
  const sessionsDir = String(config.sessionsDir || '/root/.dsh/sessions')
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/session-handoff: нет ctx.connection.fetch — маршруты не зарегистрированы')
    return
  }
  const stateRoute = {
    path: `${ROUTES}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      let url; try { url = new URL(request.url, 'http://localhost') } catch { return json({ ok: false, error: 'bad-url' }, 400) }
      const sessionId = url.searchParams.get('session') || ''
      if (sessionId && !SESSION_ID_RE.test(sessionId)) return json({ ok: false, error: 'bad-session' }, 400)
      try {
        const file = sessionId ? findLogs(sessionsDir, sessionId)[0] || '' : newestLog(sessionsDir)
        if (!file) return json({ ok: true, sessionId, messages: 0, requests: 0, ...sessionBudget(), reminder: false })
        const s = summarizeSession(file)
        return json({ ok: true, sessionId, title: s.title, messages: s.messages, requests: s.requests, turns: s.turns, steps: s.steps, compactions: s.compactions, compacted: s.compacted, pressure: s.pressure, contextWindow: s.contextWindow, contextPct: s.contextPct, cachePct: s.cachePct, savingsPerStep: s.savingsPerStep, savingsNext5: s.savingsNext5, reminder: s.reminder, nudge: s.nudge, verdict: s.verdict, reason: s.reason, thresholdPct: s.thresholdPct, largeWindowTimeTokens: s.largeWindowTimeTokens, metricSource: 'session-log-usage', tokenMeter: false })
      } catch { return json({ ok: true, sessionId, messages: 0, requests: 0, ...sessionBudget(), reminder: false }) }
    },
  }
  const makeRoute = {
    path: `${ROUTES}/make`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body; try { body = await request.json() } catch { return json({ ok: false, error: 'bad-json' }, 400) }
      try {
        const res = await makeHandoff({
          root, sessionsDir, sessionId: String(body?.sessionId || ''), target: body?.target === 'inbox' ? 'inbox' : 'docs',
          topic: String(body?.topic || ''), goal: String(body?.goal || ''), next: String(body?.next || ''), notTouch: String(body?.notTouch || ''),
          branch: String(body?.branch || ''), pr: String(body?.pr || ''), worktree: String(body?.worktree || ''),
          checks: String(body?.checks || ''), diff: String(body?.diff || ''), doubts: String(body?.doubts || ''), plain: String(body?.plain || ''),
        })
        return json({ ok: true, version: VERSION, ...res })
      } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400) }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(stateRoute), '@stratum/session-handoff: состояние')
  ctx.effect?.(() => ctx.connection.fetch.register(makeRoute), '@stratum/session-handoff: handoff')
  ctx.logger?.info?.(`@stratum/session-handoff ${VERSION}: маршруты ${ROUTES}/state и /make`)
}
