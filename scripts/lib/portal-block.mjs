/**
 * @file scripts/lib/portal-block.mjs
 * @role Общий helper генераторов блоков docs/portal/tools.md: маркеры, экранирование ячеек,
 *       проверка/замена блока и единый CLI-выход (ошибка с «✗», подсказка использования).
 */
export function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|')
}

export function blockBounds(page, start, end) {
  const i = page.indexOf(start)
  const j = page.indexOf(end)
  return i >= 0 && j > i ? { start: i, end: j + end.length } : null
}

/** Пустая строка — блок совпадает; иначе человекочитаемая причина. */
export function checkBlock(page, { start, end, block, missing, stale }) {
  const bounds = blockBounds(page, start, end)
  if (!bounds) return missing
  return page.slice(bounds.start, bounds.end) === block ? '' : stale
}

/** Заменяет блок; при append=true без маркеров дописывает секцию в конец страницы. */
export function replaceBlock(page, { start, end, block, append = false, missingError = `нет маркеров ${start} / ${end}` }) {
  const bounds = blockBounds(page, start, end)
  if (bounds) return page.slice(0, bounds.start) + block + page.slice(bounds.end)
  if (!append) throw new Error(missingError)
  return page.trimEnd() + '\n\n' + block + '\n'
}

export function cliFail(message) {
  console.error('✗ ' + message)
  return 1
}

export function cliUsage(text, hasArgs) {
  console.log('Использование: ' + text)
  return hasArgs ? 1 : 0
}
