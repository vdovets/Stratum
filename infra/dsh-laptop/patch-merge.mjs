#!/usr/bin/env node
/**
 * @file infra/dsh-laptop/patch-merge.mjs
 * @role Слияние слоя полигона с профилем: заменяет блок между маркерами, не ломая
 *       чужой YAML (штатный профиль содержит `[]` как пустой патч).
 * @exports mergeOverride, START, END
 *
 * Зачем отдельный файл: `>>` после `[]` даёт «end of the stream or a document
 * separator is expected» — проверено прогоном setup.sh 13.12. Слияние текстом
 * безопаснее: либо файл остаётся списком, либо скрипт отказывается и не портит его.
 *
 * Использование:
 *   node patch-merge.mjs --file ~/.dsh/profiles/laptop/cordis.patch.yml --block /tmp/block.yml
 *
 * Код возврата: 0 — записано (или уже так), 1 — чужой формат, 2 — аргументы.
 */
import fs from 'node:fs'

export const START = '# == dsh-laptop overrides (start) — генерирует infra/dsh-laptop/setup.sh'
export const END = '# == dsh-laptop overrides (end)'

/** Строки без комментариев и пустых — то, что YAML реально читает. */
export function meaningfulLines(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
}

/**
 * Новый текст профиля: старый блок удаляется, новый встаёт на его место.
 * Штатный пустой патч `[]` заменяется нашим списком; непустой список — дополняется.
 * @param {string} existing
 * @param {string} block
 * @returns {string}
 */
export function mergeOverride(existing, block) {
  const lines = String(existing || '').split('\n')
  const kept = []
  let skipping = false
  for (const line of lines) {
    if (line === START) {
      skipping = true
      continue
    }
    if (line === END) {
      skipping = false
      continue
    }
    if (!skipping) kept.push(line)
  }

  const meaningful = meaningfulLines(kept.join('\n'))
  const first = meaningful[0] || ''
  const isEmptyArray = meaningful.length === 1 && first === '[]'
  const isSequence = first.startsWith('-')
  const isBlank = meaningful.length === 0
  if (!isEmptyArray && !isSequence && !isBlank) {
    throw new Error('в профиле уже есть непустой патч не в виде списка — слой полигона не вставляю, чтобы не сломать YAML')
  }

  const base = kept
    .filter((line) => line.trim() !== '[]')
    .join('\n')
    .replace(/\s+$/, '')

  const body = String(block || '').trim()
  if (!body) throw new Error('пустой блок полигона')

  return `${base}\n${START}\n${body}\n${END}\n`
}

function main(argv = process.argv.slice(2)) {
  let file = ''
  let blockFile = ''
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--file') file = argv[++i] || ''
    else if (argv[i] === '--block') blockFile = argv[++i] || ''
    else throw new Error(`неизвестный аргумент: ${argv[i]}`)
  }
  if (!file || !blockFile) throw new Error('нужны --file и --block')
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const block = fs.readFileSync(blockFile, 'utf8')
  const next = mergeOverride(existing, block)
  if (next === existing) {
    console.log('слой полигона уже на месте')
    return 0
  }
  fs.writeFileSync(file, next)
  console.log('слой полигона записан')
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`профиль: ${error.message}`)
    process.exit(1)
  }
}
