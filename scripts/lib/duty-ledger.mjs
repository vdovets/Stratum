// duty-ledger — канонический разбор inbox/duty/ledger.md.
//
// Очередь append-only: закрытие пишется новой строкой `- [x]` со ссылкой на
// исходную строку — `(строка N)` после «ЗАКРЫТ/ЗАКРЫТО», «(N): ЗАКРЫТО» или
// `(N/M/...): СДЕЛАНО`. Исходная `- [ ]` остаётся на месте (текст не теряется),
// но открытой не считается: иначе один и тот же долг живёт в счёте вечно.
//
// Ссылка «строка N» без слова закрытия (например, «строка 475 дополнена»)
// закрытием не считается.

const CLOSED_WORD = '(?:ЗАКРЫТ[ОА]?|ЗАКРЫТА?|СДЕЛАНО|ПРОВЕРЕНО|ВЫПОЛНЕНО)'

/** Номера строк (1-based), которые `- [x]`-строки объявляют закрытыми. */
export function closedRefs(text) {
  const refs = new Set()
  const lines = String(text || '').split(/\r?\n/)
  for (const line of lines) {
    if (!/^\s*-\s*\[[xX]\]/.test(line)) continue
    // «(480/481/292): СДЕЛАНО/ЗАКРЫТО»
    for (const m of line.matchAll(/\((\d+(?:\s*\/\s*\d+)+)\)\s*:\s*(?:ЗАКРЫТ[ОА]?|СДЕЛАНО|ПРОВЕРЕНО|ВЫПОЛНЕНО)/g)) {
      for (const n of m[1].split('/')) refs.add(Number(n.trim()))
    }
    // «ЗАКРЫТ/ЗАКРЫТО (строка 477)»
    for (const m of line.matchAll(new RegExp(`${CLOSED_WORD}[^\\n]{0,80}?\\(строка\\s+(\\d+)\\)`, 'g'))) {
      refs.add(Number(m[1]))
    }
    // «(292): ЗАКРЫТО»
    for (const m of line.matchAll(/\((\d+)\)\s*:\s*(?:ЗАКРЫТ[ОА]?|СДЕЛАНО|ПРОВЕРЕНО|ВЫПОЛНЕНО)/g)) {
      refs.add(Number(m[1]))
    }
  }
  return refs
}

/** Открытые строки очереди с учётом закрытий ссылками. */
export function openDebtLines(text) {
  const lines = String(text || '').split(/\r?\n/)
  const closed = closedRefs(text)
  const out = []
  lines.forEach((line, i) => {
    if (!/^\s*-\s*\[\s\]\s/.test(line)) return
    const lineNo = i + 1
    if (closed.has(lineNo)) return
    const m = /^\s*-\s*\[\s\]\s+(?:P([0-3])\.\s*)?(?:(\d{4}-\d{2}-\d{2})\s*[:—-]?\s*)?(.*)$/.exec(line)
    if (!m) return
    out.push({
      lineNo,
      priority: m[1] ? `P${m[1]}` : '',
      date: m[2] || '',
      text: (m[3] || '').trim().replace(/\s+/g, ' '),
      raw: line,
    })
  })
  return out
}

/** Счёт очереди: открытые (канон) и всего строк-долгов. */
export function ledgerStats(text) {
  const lines = String(text || '').split(/\r?\n/)
  const total = lines.filter((l) => /^\s*-\s*\[[ xX]\]/.test(l)).length
  return { open: openDebtLines(text).length, total, closedRefs: closedRefs(text).size }
}
