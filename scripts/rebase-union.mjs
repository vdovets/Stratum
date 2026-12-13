#!/usr/bin/env node
// Разрешает конфликты перебазирования «объединением»: обе стороны добавляли
// строки в таблицы (реестр, матрица, карта знаний), и правильный результат —
// союз, а не выбор одной стороны. Числовые строки («Строк: **N**») берутся
// с большим N: меньшее — это просто более старый счётчик.
//
// Внимание: если один и тот же номер (PR-61) занят двумя разными объектами,
// объединение покажет это как две строки — это ошибка данных, а не конфликт.
// Такую занятость ловит `scripts/recon-ids.test.mjs`.
//
// Запускается вручную при rebase: `node scripts/rebase-union.mjs`.
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const conflictBlock = /<<<<<<< HEAD\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> [^\n]*\n/g

/** Разрешает все конфликтные блоки в тексте. Чистая функция — её и тестируем. */
export function resolveConflicts(text) {
  return text.replace(conflictBlock, (_m, ours, theirs) => {
    const countOurs = ours.match(/^- Строк: \*\*(\d+)\*\*/m)
    const countTheirs = theirs.match(/^- Строк: \*\*(\d+)\*\*/m)
    if (countOurs && countTheirs) {
      const n = Math.max(Number(countOurs[1]), Number(countTheirs[1]))
      return ours.replace(/\*\*\d+\*\*/, `**${n}**`)
    }
    const lines = []
    for (const line of [...ours.split('\n'), ...theirs.split('\n')]) {
      if (line === '' && lines[lines.length - 1] === '') continue
      if (!lines.includes(line) || line.trim() === '') lines.push(line)
    }
    while (lines.length && lines[lines.length - 1] === '') lines.pop()
    return lines.join('\n') + '\n'
  })
}

const invokedDirectly = import.meta.url === `file://${process.argv[1]}`

if (invokedDirectly) {
  const conflicted = execSync('git diff --name-only --diff-filter=U', { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)

  if (!conflicted.length) {
    console.log('конфликтов нет')
    process.exit(0)
  }

  for (const file of conflicted) {
    writeFileSync(file, resolveConflicts(readFileSync(file, 'utf8')))
    execSync(`git add ${JSON.stringify(file)}`)
    console.log(`разрешён: ${file}`)
  }
}
