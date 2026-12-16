/**
 * Local mini-AI tasks behind the «ИИ-разгрузка» toggles.
 * Every task is optional and outside the critical path: disabled/timing-out/
 * failing local AI returns a deterministic fallback and never throws.
 */
export const AI_VERSION = '0.2.1'

export const AI_DEFAULTS = {
  localAiEnabled: true,
  localAiHandoff: false,
  localAiDebts: false,
  localAiFacts: false,
  localAiExplain: false,
  localAiReport: false,
}
export const AI_TIMEOUT_MS = 30000
export const AI_NUM_PREDICT = 120

export const AI_CATALOG = [
  { key: 'localAiEnabled', group: 'ai', title: 'Локальная мини-ИИ включена', note: 'Мастер-выключатель для всех задач ниже; 0 токенов облака, модель qwen2.5:1.5b на сервере.' },
  { key: 'localAiHandoff', group: 'ai', title: 'Черновик handoff', note: 'Коротко пересказать прошлый шаг для новой сессии; таймаут 12 с, при сбое — детерминированный handoff.' },
  { key: 'localAiDebts', group: 'ai', title: 'Классификация и приоритизация долгов', note: 'Разобрать открытые строки ledger в порядке важности; CLI scripts/local-ai-tasks.mjs debts.' },
  { key: 'localAiFacts', group: 'ai', title: 'Извлечение фактов', note: 'Выделить 3–5 фактов из небольшого текста/файла; CLI scripts/local-ai-tasks.mjs facts --file X.' },
  { key: 'localAiExplain', group: 'ai', title: 'Пояснение к A/B и упавшим проверкам', note: 'Черновик объяснения цифр/ошибки; A/B --local-ai и CLI scripts/local-ai-tasks.mjs explain.' },
  { key: 'localAiReport', group: 'ai', title: 'Черновик отчёта', note: 'Короткий статус «сделано/осталось/риски»; CLI scripts/local-ai-tasks.mjs report.' },
]

export const AI_TASK_KEY = {
  handoff: 'localAiHandoff',
  debts: 'localAiDebts',
  facts: 'localAiFacts',
  explain: 'localAiExplain',
  report: 'localAiReport',
}

const SYSTEM = {
  handoff: 'Ты — краткий помощник по передаче работы. Верни 2–3 предложения по-русски, только факты из текста, без выдумок.',
  debts: 'Ты — помощник по приоритизации. Отсортируй долги P1→P3 и верни до 8 строк; не выдумывай новых долгов.',
  facts: 'Ты — экстрактор фактов. Выдели 3–5 ключевых фактов по-русски, кратко, только из текста.',
  explain: 'Ты — помощник по эксплуатации. Объясни в 2–4 предложениях, что случилось и что делать; не выдумывай.',
  report: 'Ты — помощник по статусам. Собери 5–8 строк: что сделано, что осталось, риски; только факты.',
}

const BRIEF = {
  handoff: 'Сократи прошлый диалог для передачи новой сессии:\n',
  debts: 'Приоритизируй открытые долги:\n',
  facts: 'Выдели ключевые факты из текста:\n',
  explain: 'Объясни цифры/ошибку и следующий шаг:\n',
  report: 'Собери короткий черновик статуса:\n',
}

function errText(e) {
  try { return String(e && typeof e === 'object' ? (e.message ?? e.code ?? 'error') : e) } catch { return 'error' }
}

function clean(value, max = 4000) {
  return String(value || '').replace(/\r/g, '').trim().slice(0, max)
}

export function fallbackText(task, input) {
  const text = clean(input)
  if (!text) return '(пусто)'
  if (task === 'debts') return text.split('\n').filter((l) => l.trim()).slice(0, 8).join('\n')
  return clean(text, 900)
}

export function taskAllowed(settings, task) {
  const key = AI_TASK_KEY[task]
  if (!key) return false
  return settings?.localAiEnabled === true && settings?.[key] === true
}

export async function runLocalAiTask({
  task,
  input = '',
  settings = {},
  timeoutMs = AI_TIMEOUT_MS,
  numPredict = AI_NUM_PREDICT,
  model = process.env.LOCAL_AI_MODEL || 'qwen2.5:1.5b-instruct',
  url = process.env.OLLAMA_URL || 'http://172.20.0.1:11434',
  fetchImpl = fetch,
} = {}) {
  const key = AI_TASK_KEY[task]
  if (!key) return { ok: false, error: 'bad-task', task: String(task || '') }
  const text = clean(input, 8000)
  const base = { ok: true, task, key, at: new Date().toISOString() }
  if (!settings?.localAiEnabled || !settings?.[key]) {
    return { ...base, localAi: false, fallback: true, reason: 'disabled-by-toggle', draft: fallbackText(task, text) }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(100, Number(timeoutMs) || AI_TIMEOUT_MS))
  try {
    const res = await fetchImpl(String(url).replace(/\/$/, '') + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        options: { num_predict: numPredict, temperature: 0.2 },
        messages: [
          { role: 'system', content: SYSTEM[task] || SYSTEM.report },
          { role: 'user', content: (BRIEF[task] || BRIEF.report) + text },
        ],
      }),
    })
    if (!res.ok) throw new Error(`ollama HTTP ${res.status}`)
    const json = await res.json()
    const draft = clean(json?.message?.content, 4000)
    if (!draft) throw new Error('empty answer')
    return { ...base, localAi: true, fallback: false, draft }
  } catch (e) {
    return { ...base, localAi: false, fallback: true, reason: `ollama:${errText(e).slice(0, 160)}`, draft: fallbackText(task, text) }
  } finally {
    clearTimeout(timer)
  }
}

/** Read AI toggles from <root>/var/token-tweaks.json with safe defaults. */
export function readAiSettings(root, readFileSync) {
  const out = { ...AI_DEFAULTS }
  try {
    const j = JSON.parse(readFileSync(root + '/var/token-tweaks.json', 'utf8'))
    for (const key of Object.keys(AI_DEFAULTS)) if (typeof j[key] === 'boolean') out[key] = j[key]
  } catch { /* defaults */ }
  return out
}
