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

/**
 * Решение гейта перед PR — отдельно от побочных эффектов, чтобы его можно было
 * проверить без git и сети (находка Логика 14.12: текстовый тест регрессию не ловит).
 * Порядок важен: грязное дерево судится раньше прогона (иначе прогон проверяет
 * не то, что уедет в PR), а обход — только явным маркером с причиной.
 * @param {{dirty?: string, files?: string[], runPreflight?: Function, body?: string, bypass?: string}} [options]
 * @returns {{ok: boolean, kind: 'dirty'|'red'|'bypass'|'clean', failed: string[], lines?: string[], bypassed?: string}}
 */
export function guardPreflight({ dirty = '', files = [], runPreflight = () => ({}), body = '', bypass = '' } = {}) {
  const dirtyLines = String(dirty || '').trim()
  if (dirtyLines) {
    return { ok: false, kind: 'dirty', failed: [], lines: dirtyLines.split('\n').slice(0, 5) }
  }
  const verdict = preflightVerdict(runPreflight({ scope: 'own', files }))
  if (verdict.ok) return { ok: true, kind: 'clean', failed: [] }
  const marker = String(bypass || '').trim()
  const traced = marker.length >= 8 &&
    new RegExp('^preflight-bypass:\\s*' + marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'mi').test(String(body || ''))
  if (traced) return { ok: true, kind: 'bypass', failed: verdict.failed, bypassed: marker }
  return { ok: false, kind: 'red', failed: verdict.failed }
}
