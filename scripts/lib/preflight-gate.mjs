/**
 * @file scripts/lib/preflight-gate.mjs
 * @role Гейт предполётного прогона для `gh-pr`: те же шаги, что у `pr-ready`,
 *       но в момент открытия PR, а не «когда вспомню».
 * @exports preflightVerdict
 *
 * Почему отдельным файлом: `gh-pr.mjs` при импорте читает remote и токен, поэтому
 * тестам нужен только чистый вердикт, без побочных эффектов.
 */

/**
 * Итог прогона `pr-ready`: отказ и список упавших шагов.
 * @param {{ok?: boolean, steps?: Array<{name: string, ok: boolean}>}} [result]
 * @returns {{ok: boolean, failed: string[]}}
 */
export function preflightVerdict(result) {
  const steps = Array.isArray(result && result.steps) ? result.steps : []
  const failed = steps.filter((step) => !step || !step.ok).map((step) => (step && step.name) || 'шаг без имени')
  const ok = Boolean(result && result.ok) && failed.length === 0 && steps.length > 0
  return { ok, failed }
}
