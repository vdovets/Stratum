// acceptance — проверка приёмки до публикации: карточка называет носитель,
// носитель существует, и «написаны до кода» не расходится с временем файла.
//
// Зачем: класс S-2026-12-0053 повторился трижды — приёмка писалась после кода,
// лежала в /tmp и исчезала, а карточка утверждала «до» (S-2026-12-0060, 0062,
// 0069, 0074). Правило без проверки не работает, поэтому проверка живёт здесь,
// а вызывается из scripts/gh-pr.mjs в момент публикации.

import { statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

/**
 * Маркер ошибки «приёмка после кода». Строкой, а не кодом: ошибки приёмки —
 * человекочитаемые строки, а gh-pr должен отличать одну от остальных.
 */
export const LATE_ACCEPTANCE_MARKER = 'приёмка написана после кода'

/**
 * Снять ошибку «после кода» по осознанному обходу.
 * @param errors — список ошибок приёмки
 * @param reason — причина из --allow-late-acceptance (пустая — обхода нет)
 * @returns { errors, bypassed } — без снятой ошибки и признак, что обход сработал
 */
export function dropLateAcceptance(errors, reason) {
  if (!reason) return { errors, bypassed: false }
  const kept = errors.filter((item) => !String(item).includes(LATE_ACCEPTANCE_MARKER))
  return { errors: kept, bypassed: kept.length !== errors.length }
}

/**
 * Строка «приёмка:» карточки (первая). Проверки «до/после» судят её, а не весь текст:
 * иначе честная карточка со словом «после» в другом разделе получает ложный блок,
 * а «до/после — тестами» — это замер, а не время написания вопросов.
 */
export function acceptanceLine(cardText) {
  const line = /^[-*]?\s*приёмка:\s*(.+)$/im.exec(String(cardText || ''))
  return line ? line[1] : ''
}

/**
 * Приёмка написана после кода? Признак — только явная формулировка в строке:
 * «после кода»/«после правки»/«после первого блока»/«постфактум». Пара «до/после» — замер
 * результата, а не время вопросов (AGENTS.md сам предписывает такую запись).
 */
export function lateAcceptance(cardText) {
  const line = acceptanceLine(cardText)
  if (!line) return false
  if (/до\s*\/\s*после/iu.test(line)) return false
  // «после первого блока» — тот же класс (находка Логика 14.12: формулировка обходила проверку).
  return /(после\s+(кода|правки|изменений|первого\s+блока|первой\s+правки)|постфактум)/iu.test(line)
}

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
  // «после кода» проверяем и без пути к носителю: карточка без носителя тоже
  // может объявить приёмку постфактум (15 из 136 карточек в декабре без пути).
  if (lateAcceptance(cardText)) {
    errors.push(LATE_ACCEPTANCE_MARKER + ' — приёмка не проверяет то, что ею оправдывают (S-2026-12-0060)')
  }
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
  // Время файла — факт, словарь формулировок — нет: носитель новее первого
  // коммита ветки значит, что вопросы написали после кода, как бы это ни назвали.
  if (firstCommitMs && mtime > firstCommitMs) {
    errors.push(LATE_ACCEPTANCE_MARKER + ' — носитель приёмки новее первого коммита ветки (mtime > firstCommitMs): вопросы написаны после кода (S-2026-12-0094)')
  }
  return { path, errors, warnings }
}
