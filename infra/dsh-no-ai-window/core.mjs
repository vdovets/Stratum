// Ядро «красного окна» решений: можно ли просьбу выполнить без ИИ.
// Без сети и без модели; общее для CLI, плагина и тестов.
export const BASELINE_AVG_PROMPT = 345779
export const BASELINE_NEW_SESSION = 9541

const MECHANICAL = [
  /провер/i, /посчита/i, /собер/i, /созда/i, /переимен/i, /скопиру/i, /удал/i,
  /обнов/i, /исправ/i, /покаж/i, /вывед/i, /отч[её]т/i, /статус/i, /лог/i,
  /файл/i, /ссылк/i, /тест/i, /свер/i, /сравни/i, /замер/i, /депло/i,
  /вылож/i, /установ/i, /отправ/i, /найд/i, /прочита/i, /откр/i, /запуст/i,
  /сформиру/i, /скрипт/i, /таймер/i, /расписан/i, /инвентар/i, /реестр/i,
]
const JUDGMENT = [
  /продума/i, /предлож/i, /объясн/i, /реши/i, /оцен/i, /выбер/i, /выбор/i,
  /спроектир/i, /придума/i, /напиши (?:статью|текст|письмо|пост)/i,
  /сформулир/i, /разбер/i, /дай совет/i, /проанализир/i, /мнение/i,
  /что делать/i, /как лучше/i, /почему/i,
]

/** Классификация просьбы по ключевым признакам. */
export function classifyRequest(text) {
  const s = String(text || '').toLowerCase()
  const mechanical = MECHANICAL.some((re) => re.test(s))
  const judgment = JUDGMENT.some((re) => re.test(s))
  if (mechanical && judgment) return 'частично'
  if (mechanical) return 'без ИИ'
  if (judgment) return 'нужен ИИ'
  return 'не определено'
}

function suggestions(text) {
  const s = String(text || '').toLowerCase()
  const out = []
  if (/ссылк/.test(s)) out.push('`node scripts/links-check.mjs`')
  if (/секрет/.test(s)) out.push('`bash scripts/check-secrets.sh`')
  if (/журнал/.test(s)) out.push('`node scripts/journal-check.mjs` / `journal/build.py`')
  if (/инвентар/.test(s)) out.push('`node scripts/inventory.mjs --check`')
  if (/карт[аы] знаний/.test(s)) out.push('`node scripts/knowledge-map.mjs --query "…"`')
  if (/тест/.test(s)) out.push('`node --test <файл>.test.mjs`')
  if (/статус|лог/.test(s)) out.push('`node scripts/token-report.mjs` / `node scripts/host-pulse.mjs`')
  if (/портал/.test(s)) out.push('`node scripts/portal-sync.mjs --check`')
  if (/github|pull request|PR\b/i.test(s)) out.push('`node scripts/pr-ready.mjs`, `node scripts/gh-pr.mjs`')
  if (!out.length) out.push('сначала поиск готового: `node scripts/knowledge-map.mjs --query "…"`')
  return [...new Set(out)]
}

/** Собрать окно решения. `text` — просьба владельца. */
export function buildWindow(text, { avgPrompt = BASELINE_AVG_PROMPT, newSessionPrompt = BASELINE_NEW_SESSION } = {}) {
  const verdict = classifyRequest(text)
  const fmt = (n) => (Number(n) > 0 ? Math.round(Number(n)).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') : '—')
  const avg = fmt(avgPrompt)
  const fresh = fmt(newSessionPrompt)
  const cost = `скрипт: 0 токенов модели; старт новой сессии DSH: ≈${fresh} токенов промпта (AGENTS+скиллы+схема, оценка); средний запрос за 14 дн.: ≈${avg}`
  const gain = verdict === 'без ИИ'
    ? 'модель не нужна: детерминированный результат, повторяемо, без ожидания ответа'
    : verdict === 'частично'
      ? 'механическую часть — скриптом (0 токенов), модель — только на суждение'
      : verdict === 'нужен ИИ'
        ? 'суждение/текст: сначала собрать факты скриптом, модель не тащит лишнее'
        : 'непонятно: уточнить просьбу, не запускать модель «на всякий случай»'
  const analysis = verdict === 'без ИИ'
    ? 'в просьбе есть механические признаки (проверить/собрать/посчитать/обновить)'
    : verdict === 'частично'
      ? 'есть и механическая часть, и суждение: разделить на скрипт + короткий вывод'
      : verdict === 'нужен ИИ'
        ? 'нужны формулировка, объяснение или выбор варианта'
        : 'ключевых признаков не найдено; лучше сначала спросить/уточнить'
  return {
    verdict,
    ruleGain: gain,
    cost,
    analysis,
    maxWithoutAi: suggestions(text).join(', '),
    needsAi: verdict === 'нужен ИИ' ? 'да — суждение/формулировка' : verdict === 'частично' ? 'да — только на суждение' : 'нет',
  }
}

export function formatWindow(w) {
  return [
    '⚠️ КРАСНОЕ ОКНО: можно ли без ИИ (красный — не запрет, а проверка)',
    `• Вердикт: ${w.verdict}`,
    `• Что даст правило: ${w.ruleGain}`,
    `• Затрата: ${w.cost}`,
    `• Анализ: ${w.analysis}`,
    `• Максимально без ИИ: ${w.maxWithoutAi}`,
    `• Где нужен ИИ: ${w.needsAi}`,
  ].join('\n')
}
