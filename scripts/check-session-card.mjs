#!/usr/bin/env node
/**
 * @file scripts/check-session-card.mjs
 * @role Карточка сессии по скелету: шапка, цель, контракт, проверки, дифф и «Простыми словами».
 * @usage node scripts/check-session-card.mjs <карточки…> | --all
 * @invariants Только читает файлы; шаблон и active.md пропускаются по точному имени,
 *             а не по подстроке: карточка вида *-session-active.md проверяется.
 * @exports checkCard, cardFiles
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { validateDebts } from './lib/session-debts.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const HEAD_FIELDS = ['topic', 'branch', 'worktree', 'date', 'guards']
const MARKERS = [
  [/^##\s+Цель/im, 'раздел «Цель»'],
  [/контракт/i, 'слово «контракт»'],
  [/^##\s+Проверки/im, 'раздел «Проверки»'],
  [/^##\s+Дифф/im, 'раздел «Дифф»'],
  [/^##\s+Сомнения/im, 'раздел «Сомнения»'],
  [/^##\s+Публикация/im, 'раздел «Публикация»'],
  [/^Простыми словами:/im, 'строка «Простыми словами»'],
  [/^[-*]?\s*приёмка:\s*\S+/im, 'строка «приёмка: N вопросов, до/после»'],
]

/** Бюджет витка (решение 0021) обязателен для карточек, заведённых с этой даты:
 *  шаблон получил строку 13.12, поэтому карточки того дня ещё не краснеют. */
const BUDGET_SINCE = '2026-12-14'
const BUDGET = [/^[-*]?\s*долгов заведено:\s*\S+/im, 'строка «долгов заведено: N / в очередь: M»']

const CARDS_DIR = join('docs', 'sessions')
/** Пропускаем ровно эти имена файлов: «-session-active.md» карточкой быть не перестаёт. */
const SKIP_NAMES = new Set(['_template.md', 'active.md'])
/** Состояния карточки для диспетчера (18.12). */
const STATE_VALUES = ['active', 'waiting', 'parked', 'ready', 'archived']
/** Новые поля и ## Долги обязательны с этой даты (старые карточки не краснеют). */
const DISPATCHER_SINCE = '2026-12-19'
/** План и строка «Портал:» обязательны для карточек с этой даты (долг 276). */
const PLAN_SINCE = '2026-12-25'

/** Имена карточек в каталоге: точное совпадение с SKIP_NAMES, без подстрок.
 *  Каталога нет — null (сломанный checkout), карточек нет — пустой список. */
export function cardFiles(root = ROOT) {
  let names
  try { names = readdirSync(join(root, CARDS_DIR)) } catch { return null }
  return names.filter((name) => name.endsWith('.md') && !SKIP_NAMES.has(name)).sort()
}

export function checkCard(text, name = 'карточка') {
  const errors = []
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!head) return [`${name}: нет шапки ---`]
  for (const field of HEAD_FIELDS) {
    if (!new RegExp(`^${field}:\\s*\\S`, 'm').test(head[1])) errors.push(`${name}: в шапке нет поля ${field}`)
  }
  for (const [re, label] of MARKERS) {
    if (!re.test(text)) errors.push(`${name}: нет ${label}`)
  }
  // Бюджет витка — только для новых карточек: старые («legacy» и до 13.12) его не знают.
  const day = /^date:\s*(\d{4}-\d{2}-\d{2})/m.exec(head[1])
  const legacyCard = /^legacy:\s*true$/m.test(head[1])
  if (!legacyCard && day && day[1] >= BUDGET_SINCE && !BUDGET[0].test(text)) {
    errors.push(`${name}: нет ${BUDGET[1]} — бюджет витка обязателен с ${BUDGET_SINCE} (решение 0021)`)
  }
  if (!legacyCard && day && day[1] >= PLAN_SINCE) {
    if (!/^##\s+План/im.test(text)) errors.push(`${name}: нет раздела «План» — обязателен с ${PLAN_SINCE}`)
    if (!/^\s*(?:[-*]\s*)?(?:\d+[.)]\s*)?Портал:/im.test(text)) errors.push(`${name}: нет строки «Портал:» в плане — обязательна с ${PLAN_SINCE}`)
  }
  const pub = /^##\s+Публикация[^\n]*\n+([^\n]*)/im.exec(text)
  // Только sha или «нет»: «—» и номер PR — не публикация. Иначе мина в
  // scripts/cards-skeleton.mjs остаётся: карточка с «—» проходит проверку и не переносится.
  if (pub && !/^([0-9a-f]{7,40}|нет)$/i.test(pub[1].trim())) errors.push(`${name}: в «Публикации» нужен sha или «нет», а не «${pub[1].trim()}»`)
  // legacy-карточки хранят полный исходный текст в архиве: лимит строк к ним не применяем.
  // legacy — только в шапке и только вместе с архивом: иначе маркер отключает лимит молча.
  const legacyFlag = /^legacy:\s*true$/m.test(head[1])
  // Диспетчер (18.12): state, last-touched и ## Долги — для карточек нового формата.
  // Старые карточки (до 2026-12-19 и без state/last-touched) не краснеют: их 200+.
  const stateLine = /^state:\s*(\S+)/m.exec(head[1])
  const lastLine = /^last-touched:\s*(\S+)/m.exec(head[1])
  const newFormat = Boolean(stateLine || lastLine) || (day && day[1] >= DISPATCHER_SINCE)
  if (stateLine && !STATE_VALUES.includes(stateLine[1])) errors.push(`${name}: state вне списка ${STATE_VALUES.join('|')}`)
  if (lastLine && !/^\d{4}-\d{2}-\d{2}$/.test(lastLine[1])) errors.push(`${name}: last-touched не дата YYYY-MM-DD`)
  if (newFormat) {
    if (!stateLine) errors.push(`${name}: в шапке нет поля state`)
    if (!lastLine) errors.push(`${name}: в шапке нет поля last-touched`)
    if (!/^status:\s*\S/m.test(head[1])) errors.push(`${name}: в шапке нет поля status`)
    for (const error of validateDebts(text, { root: ROOT }).errors) errors.push(`${name}: ${error}`)
  }
  const hasArchive = /^##\s+Архив \(до скелета\)/im.test(text)
  if (legacyFlag && !hasArchive) errors.push(`${name}: legacy: true без раздела «Архив (до скелета)»`)
  const legacy = legacyFlag && hasArchive
  if (!legacy && text.split('\n').length > 41) errors.push(`${name}: больше 40 строк (устав §3)`)
  return errors
}

function main() {
  const args = process.argv.slice(2)
  const files = args.filter((arg) => !arg.startsWith('--'))
  const quiet = args.includes('--quiet')
  let cards = files
  if (!cards.length && args.includes('--all')) {
    const names = cardFiles()
    if (names === null) {
      console.error('ошибка: нет каталога ' + join(ROOT, CARDS_DIR))
      return 1
    }
    if (!names.length) {
      if (!quiet) console.log('карточки: нечего проверять — кроме шаблона и active.md файлов нет')
      return 0
    }
    cards = names.map((name) => join(CARDS_DIR, name))
  }
  if (!cards.length) {
    console.error('использование: node scripts/check-session-card.mjs <карточки…> | --all')
    return 2
  }
  const errors = []
  for (const file of cards) {
    if (SKIP_NAMES.has(basename(file))) continue
    errors.push(...checkCard(readFileSync(join(ROOT, file), 'utf8'), file))
  }
  if (errors.length) {
    for (const error of errors) console.error('ошибка: ' + error)
    return 1
  }
  if (!quiet) console.log(`карточки: ${cards.length}, скелет на месте`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
