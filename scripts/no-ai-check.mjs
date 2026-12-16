#!/usr/bin/env node
// no-ai-check — красное окно решения: можно ли просьбу выполнить без ИИ.
//
// Зачем: правило владельца «сначала скрипт / математика / кэш / пресет, ИИ —
// только там, где нужно суждение» должно быть видно в каждом ходе, а не жить
// в голове. Скрипт даёт детерминированный черновик окна по тексту просьбы:
// вердикт, что даст правило, затрату, анализ и максимальный путь без модели.
//
//   node scripts/no-ai-check.mjs --request "проверь ссылки в docs"
//   node scripts/no-ai-check.mjs --file inbox/request.txt --json
//
// Это подсказка, а не приговор: окончательное решение — за сессией.

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'docs', 'tasks', 'savings-baseline.json')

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

function baselineAvgPrompt() {
  try {
    return Number(JSON.parse(readFileSync(BASELINE, 'utf8')).totals?.avgPrompt) || 0
  } catch {
    return 0
  }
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
export function buildWindow(text, { avgPrompt = baselineAvgPrompt() } = {}) {
  const verdict = classifyRequest(text)
  const avg = avgPrompt > 0 ? Math.round(avgPrompt).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') : '—'
  const cost = `скрипт: 0 токенов модели; новая сессия DSH: ≈${avg} токенов промпта (база 14 дн., оценка)`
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
  const maxWithoutAi = suggestions(text).join(', ')
  return {
    verdict,
    ruleGain: gain,
    cost,
    analysis,
    maxWithoutAi,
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

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') { out.json = true; continue }
    if (a === '--request' || a === '--file') { out[a.slice(2)] = argv[i + 1] || ''; i += 1; continue }
    if (a === '--help' || a === '-h') { out.help = true; continue }
    out.error = 'неизвестный аргумент ' + a
  }
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('использование: node scripts/no-ai-check.mjs --request "<текст>" | --file <файл> [--json]')
    process.exit(0)
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); process.exit(2) }
  let text = opts.request || ''
  if (opts.file) {
    if (!existsSync(opts.file)) { console.error('нет файла: ' + opts.file); process.exit(2) }
    text = readFileSync(opts.file, 'utf8')
  }
  if (!String(text).trim()) { console.error('нужен --request или --file с текстом'); process.exit(2) }
  const w = buildWindow(text)
  console.log(opts.json ? JSON.stringify(w, null, 2) : formatWindow(w))
}
