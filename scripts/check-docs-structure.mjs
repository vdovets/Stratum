#!/usr/bin/env node
// check-docs-structure — структура длинных документов не ломается молча.
//
// Зачем: 13.12 в /incidents.html попали потерянный заголовок и дубль вступления,
// и узнали об этом глазами. Здесь — три дешёвые проверки на то, что ломается тихо:
// один H1 и он первый, нет двух одинаковых абзацев подряд, блоки ``` закрыты.
// Внутрь ```-блоков проверки не заходят: сниппет с `#` — не заголовок.
//
//   node scripts/check-docs-structure.mjs [файлы…]   # по умолчанию docs/incidents.md
//   node scripts/check-docs-structure.mjs --quiet    # только ошибки
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = join(HERE, '..')
export const DEFAULT_FILES = ['docs/incidents.md']
const MIN_DUP = 40

/**
 * Проверить структуру markdown. Чистая функция — для тестов.
 * @returns {{errors: Array<{line:number, message:string}>}}
 */
export function checkStructure(text = '') {
  const errors = []
  const lines = String(text).split('\n')
  const inFence = new Array(lines.length).fill(false)

  // 0. Разметить ```-блоки: внутри сниппета `#` — это комментарий, а не H1.
  let openFence = 0
  lines.forEach((line, i) => {
    const isFence = line.trim().startsWith('```')
    if (isFence) {
      if (openFence === 0) openFence = i + 1
      else openFence = 0
      inFence[i] = true
      return
    }
    inFence[i] = openFence !== 0
  })
  if (openFence) errors.push({ line: openFence, message: 'незакрытый блок ```' })

  // 1. Один H1 и он первый среди непустых строк (вне блоков).
  const h1 = []
  let firstContent = null
  lines.forEach((line, i) => {
    if (inFence[i]) return
    if (line.startsWith('# ')) h1.push(i + 1)
    if (firstContent === null && line.trim()) firstContent = i + 1
  })
  if (h1.length === 0) errors.push({ line: 1, message: 'нет заголовка H1 («# …»)' })
  else if (h1.length > 1) errors.push({ line: h1[1], message: `второй H1 (первый — строка ${h1[0]})` })
  else if (firstContent !== h1[0]) errors.push({ line: h1[0], message: 'H1 не первая непустая строка' })

  // 2. Два одинаковых абзаца подряд — класс «дубль вступления».
  let prev = ''
  let prevLine = 0
  lines.forEach((line, i) => {
    if (inFence[i]) return
    const t = line.trim()
    if (!t) return
    if (t === prev && t.length >= MIN_DUP) {
      errors.push({ line: i + 1, message: `подряд идёт тот же абзац, что в строке ${prevLine}` })
    }
    prev = t
    prevLine = i + 1
  })

  return { errors }
}

export function checkFiles(files = DEFAULT_FILES, root = ROOT, exists = existsSync) {
  const report = []
  for (const file of files) {
    if (!exists(join(root, file))) {
      report.push({ file, errors: [{ line: 1, message: 'файла нет' }] })
      continue
    }
    report.push({ file, errors: checkStructure(readFileSync(join(root, file), 'utf8')).errors })
  }
  return report
}

function main(argv) {
  const args = argv.slice(2)
  const quiet = args.includes('--quiet')
  const files = args.filter((a) => !a.startsWith('--'))
  const report = checkFiles(files.length ? files : DEFAULT_FILES)
  let broken = 0
  for (const item of report) {
    if (item.errors.length === 0) {
      if (!quiet) console.log(`структура: ${item.file} — ок`)
      continue
    }
    broken += 1
    for (const e of item.errors) console.error(`${item.file}:${e.line}: ${e.message}`)
  }
  return broken ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv)
}
