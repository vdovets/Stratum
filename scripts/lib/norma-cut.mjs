// norma-cut — рецизия «Нормы» (этап N3): срез находок по «да» владельца.
//
// Зачем: N0–N2 только читают и готовят черновики. Рецизия — шаг, который
// реально меняет корпус: висячая ссылка снимается (markdown-ссылка оставляет
// текст, путь в кодах теряет верхний каталог — становится подписью, а не
// ссылкой на репозиторий), у раздела без даты появляется дата пересмотра.
//
// Каждый срез пишется строкой в `var/norma/ledger.jsonl` (batch, файлы,
// restored_from — коммит до среза) и событием `norma.cut` в шину Спирали.
// Откат — `node scripts/norma.mjs restore --batch <id>`: git checkout из
// restored_from по файлам журнала.
//
// Не зовёт модели и не лезет в сеть: решение принимает человек (поле
// `proposal` пакета), код делает механическую часть.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const CUT_VERSION = 1

/** Идентификатор среза: CL-cut-ГГГГММДДЧЧММССммм (UTC, до миллисекунд — срезы не сливаются). */
export function cutBatchId(now = new Date()) {
  return 'CL-cut-' + now.toISOString().replace(/[-:T.Z]/g, '').slice(0, 17)
}

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Висячая ссылка → строка без ссылки. Чистая функция: текст → текст. */
export function cutDanglingLine(line, ref) {
  const esc = escapeRe(ref)
  const linked = line.replace(new RegExp(`\\[([^\\]]*)\\]\\(${esc}(?:#[^)]*)?\\)`, 'g'), '$1')
  if (linked !== line) return linked
  const rest = String(ref).split('/').slice(1).join('/')
  if (!rest) return line
  return line.replace(new RegExp('`' + esc + '`', 'g'), '`' + rest + '`')
}

/** Раздел без даты (или с датой): дата пересмотра в заголовке `## …`. */
export function cutReviewLine(line, today = new Date()) {
  if (!/^##\s+/.test(line)) return line
  const day = new Date(today).toISOString().slice(0, 10)
  if (/\(\d{4}-\d{2}-\d{2}\)/.test(line)) return line.replace(/\(\d{4}-\d{2}-\d{2}\)/, `(${day})`)
  return line + ` (${day})`
}

/**
 * План среза: чистый расчёт по находкам и файлам (файлы — через readFile).
 * Несколько находок в одной строке применяются последовательно.
 * @returns {{items: Array, skipped: Array, files: Array}}
 */
export function buildCutPlan(
  findings = [],
  { root = '.', today = new Date(), readFile = (p) => readFileSync(p, 'utf8') } = {},
) {
  const items = []
  const skipped = []
  const byFile = new Map()
  for (const f of findings) {
    const file = (f && f.object && f.object.file) || (f && f.file)
    if (!f || !file) continue
    if (!byFile.has(file)) byFile.set(file, { file, lines: null })
    const entry = byFile.get(file)
    if (entry.lines === null) {
      try {
        entry.lines = readFile(join(root, file)).split('\n')
      } catch (error) {
        entry.lines = undefined
        entry.error = error && error.message
      }
    }
    if (!Array.isArray(entry.lines)) {
      skipped.push({ id: f.id, reason: `файл не читается: ${file}` })
      continue
    }
    const lineNo = Number((f.object && f.object.line) ?? f.line)
    const idx = lineNo - 1
    if (f.kind === 'dangling') {
      const changes = []
      entry.lines.forEach((line, i) => {
        const next = cutDanglingLine(line, f.ref)
        if (next !== line) {
          changes.push({ line: i + 1, before: line, after: next })
          entry.lines[i] = next
        }
      })
      if (!changes.length) {
        skipped.push({ id: f.id, reason: 'нечего резать: текст не изменился' })
        continue
      }
      const first = changes.find((c) => c.line === lineNo) || changes[0]
      items.push({
        id: f.id, kind: f.kind, severity: f.severity, file, line: lineNo, ref: f.ref,
        before: first.before, after: first.after, changes,
      })
      continue
    }
    if (!Number.isInteger(idx) || idx < 0 || idx >= entry.lines.length) {
      skipped.push({ id: f.id, reason: `строки ${lineNo} нет` })
      continue
    }
    const before = entry.lines[idx]
    const after = f.kind === 'no-review' || f.kind === 'expired' ? cutReviewLine(before, today) : before
    if (after === before) {
      skipped.push({ id: f.id, reason: 'нечего резать: текст не изменился' })
      continue
    }
    entry.lines[idx] = after
    items.push({
      id: f.id, kind: f.kind, severity: f.severity, file, line: lineNo, ref: f.ref,
      before, after, changes: [{ line: lineNo, before, after }],
    })
  }
  const files = []
  for (const entry of byFile.values()) {
    if (!Array.isArray(entry.lines)) continue
    files.push({ file: entry.file, text: entry.lines.join('\n') })
  }
  return { items, skipped, files }
}

/** Записать строку журнала среза (append-only). Возвращает путь журнала. */
export function writeCutLedger(dir, row) {
  mkdirSync(dir, { recursive: true })
  const ledger = join(dir, 'ledger.jsonl')
  appendFileSync(ledger, JSON.stringify({ schema_version: CUT_VERSION, ...row }) + '\n', 'utf8')
  return ledger
}

/** Печать плана среза человеку. */
export function printCut(plan, log = console.log) {
  log(`срез: ${plan.items.length} находок · файлов: ${plan.files.length} · пропущено: ${plan.skipped.length}`)
  for (const item of plan.items) {
    log(`${item.severity} ${item.id}  ${item.file}:${item.line} → ${item.ref}`)
    log(`   - ${item.before}`)
    log(`   + ${item.after}`)
  }
  for (const entry of plan.skipped) log(`пропуск ${entry.id}: ${entry.reason}`)
}
