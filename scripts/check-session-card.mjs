#!/usr/bin/env node
/**
 * @file scripts/check-session-card.mjs
 * @role Карточка сессии по скелету: шапка, цель, контракт, проверки, дифф и «Простыми словами».
 * @usage node scripts/check-session-card.mjs docs/sessions/<карточка>.md …
 * @invariants Только читает файлы; шаблон (_template.md) не проверяется.
 * @exports checkCard
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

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
  const pub = /^##\s+Публикация[^\n]*\n+([^\n]*)/im.exec(text)
  if (pub && !/^([0-9a-f]{7,40}|нет|—)$/i.test(pub[1].trim())) errors.push(`${name}: в «Публикации» нужен sha или «нет», а не «${pub[1].trim()}»`)
  // legacy-карточки хранят полный исходный текст в архиве: лимит строк к ним не применяем.
  // legacy — только в шапке и только вместе с архивом: иначе маркер отключает лимит молча.
  const legacyFlag = /^legacy:\s*true$/m.test(head[1])
  const hasArchive = /^##\s+Архив \(до скелета\)/im.test(text)
  if (legacyFlag && !hasArchive) errors.push(`${name}: legacy: true без раздела «Архив (до скелета)»`)
  const legacy = legacyFlag && hasArchive
  if (!legacy && text.split('\n').length > 41) errors.push(`${name}: больше 40 строк (устав §3)`)
  return errors
}

function main() {
  const files = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
  const quiet = process.argv.includes('--quiet')
  const cards = files.length
    ? files
    : (existsSync(join(ROOT, 'docs/sessions'))
      ? readFileSync('/dev/stdin', 'utf8').split('\n').filter(Boolean)
      : [])
  if (!cards.length) {
    console.error('использование: node scripts/check-session-card.mjs <карточки…>')
    return 2
  }
  const errors = []
  for (const file of cards) {
    if (basename(file) === '_template.md') continue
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
