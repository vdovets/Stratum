// acceptance — проверка приёмки до публикации: карточка называет носитель,
// носитель существует, и «написаны до кода» не расходится с временем файла.
//
// Зачем: класс S-2026-12-0053 повторился трижды — приёмка писалась после кода,
// лежала в /tmp и исчезала, а карточка утверждала «до» (S-2026-12-0060, 0062,
// 0069, 0074). Правило без проверки не работает, поэтому проверка живёт здесь,
// а вызывается из scripts/gh-pr.mjs в момент публикации.

import { statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

/** Путь к носителю приёмки из строки карточки; null — пути нет. */
export function acceptancePath(cardText) {
  const line = /^[-*]?\s*приёмка:\s*(.+)$/im.exec(String(cardText || ''))
  if (!line) return null
  const path = /([\w./-]+\.md)/.exec(line[1])
  return path ? path[1] : null
}

/** Карточка утверждает, что вопросы написаны до кода. */
export function claimsBefore(cardText) {
  const line = /^[-*]?\s*приёмка:\s*(.+)$/im.exec(String(cardText || ''))
  if (!line) return false
  return /(^|[^\p{L}])(до)([^\p{L}]|$)/iu.test(line[1]) && !/после/iu.test(line[1])
}

/**
 * Решение проверки. `stat` — функция (путь → mtimeMs | null), `firstCommitMs` —
 * время первого коммита ветки; их подставляет вызывающий, чтобы функция осталась чистой.
 */
export function checkAcceptance({ cardText = '', stat = () => null, firstCommitMs = null, root = process.cwd() } = {}) {
  const errors = []
  const warnings = []
  const path = acceptancePath(cardText)
  if (!path) {
    warnings.push('в строке «приёмка:» нет пути к носителю — вопросы нечем проверить (protocol §3)')
    return { path: null, errors, warnings }
  }
  // inbox/ живёт в основном каталоге, а не в дереве ветки: root передаёт вызывающий.
  const absolute = isAbsolute(path) ? path : join(root, path)
  const mtime = stat(absolute)
  if (mtime === null) {
    errors.push(`носитель приёмки не найден: ${path} — держите его в inbox/acceptance/ (S-2026-12-0062)`)
    return { path, errors, warnings }
  }
  if (path.startsWith('/tmp') || path.includes('/tmp/')) {
    errors.push(`носитель приёмки во временном каталоге (${path}) — /tmp исчезает, перенесите в inbox/acceptance/`)
  }
  // «после кода» — честная, но нарушающая правило строка: показываем, не блокируем.
  if (!claimsBefore(cardText) && /после/iu.test(cardText)) {
    warnings.push('карточка говорит «после кода» — приёмка не проверяет то, что ею оправдывают (S-2026-12-0060)')
  }
  if (claimsBefore(cardText) && firstCommitMs && mtime > firstCommitMs) {
    warnings.push('карточка говорит «написаны до кода», а файл новее первого коммита ветки — проверьте честность строки (S-2026-12-0074)')
  }
  return { path, errors, warnings }
}
