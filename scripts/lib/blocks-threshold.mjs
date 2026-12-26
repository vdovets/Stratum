/**
 * @file scripts/lib/blocks-threshold.mjs
 * @role Один порог «Простыми словами» для всех: сколько строк нужно на N шагов.
 *       Раньше формул было две — `recall --blocks` сравнивал blocks < steps/40
 *       (482 шага → ругался на 12 строк), а `session-close` брал floor(steps/40)
 *       (12 шагов → пропускал). Расходились ровно на этой сессии (находка
 *       Методиста 14.12). Машинная норма в правилах — не меньше ceil(шагов/40)
 *       строк за сессию (минимум одна); блоки скрипт не считает, поэтому это
 *       нижняя граница. 482 шага требуют 13 строк.
 */

export const RATIO_STEPS = 40

/**
 * Сколько строк «Простыми словами» ожидается при таком числе шагов.
 * @param {number} steps — шагов в журнале сессии
 * @param {number} [ratio] — шагов на одну строку
 * @returns {number} — минимум 1
 */
export function expectedBlocks(steps, ratio = RATIO_STEPS) {
  const n = Number(steps) || 0
  const r = Number(ratio) || RATIO_STEPS
  if (n <= 0) return 1
  return Math.max(1, Math.ceil(n / r))
}

/** Хватает ли строк: одна функция и один ответ для recall и session-close. */
export function blocksShort(steps, blocks, ratio = RATIO_STEPS) {
  const need = expectedBlocks(steps, ratio)
  return { ok: (Number(blocks) || 0) >= need, need, steps: Number(steps) || 0, blocks: Number(blocks) || 0 }
}

/**
 * Гейт R-27: в каждой видимой реплике-итоге должны быть «Простыми словами:»
 * и «Без ИИ:». Для старых отчётов без списка unchecked — прежний порог.
 */
export function replyGate(report) {
  if (!report) return { ok: false, need: 0, steps: 0, blocks: 0, visible: 0, unchecked: [] }
  if (!Array.isArray(report.unchecked)) return blocksShort(report.steps, report.blocks)
  const visible = Number(report.visibleReplies) || 0
  const unchecked = report.unchecked
  const short = blocksShort(report.steps, report.blocks)
  return {
    ok: unchecked.length === 0 && short.ok,
    need: Math.max(visible, short.need),
    visible,
    unchecked,
    steps: Number(report.steps) || 0,
    blocks: Number(report.blocks) || 0,
    needBlocks: short.need,
    blocksOk: short.ok,
  }
}
