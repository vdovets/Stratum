#!/usr/bin/env node
/**
 * @file scripts/session-blocks-check.mjs
 * @role Гейт «Простыми словами» в pr-ready/gh-pr: берёт журнал текущей сессии
 *       и проверяет строки тем же порогом, что session-close (ceil(шагов/40)).
 * @exports checkSessionBlocks
 * @invariants Только читает журнал; в CI без DSH_SESSION_ID шаг честно пропускается.
 */
import { blocksReport } from './recall.mjs'
import { checkBlocks } from './session-close.mjs'

export function checkSessionBlocks({ session = process.env.DSH_SESSION_ID || '', report } = {}) {
  if (!session) {
    return { ok: true, skipped: true, out: 'DSH_SESSION_ID пуст — журнал сессии не определить; гейт «Простыми словами» пропущен' }
  }
  let data = report
  if (data === undefined) {
    try {
      data = blocksReport({ session })
    } catch {
      data = null
    }
  }
  const gate = checkBlocks(data)
  const lines = []
  if (data) lines.push(`сессия ${session}: шагов ${data.steps}, строк «Простыми словами» ${data.blocks}`)
  for (const warning of gate.warnings || []) lines.push('внимание: ' + warning)
  if (!gate.ok) {
    return { ok: false, out: [...lines, gate.failed || 'нет строк «Простыми словами»'].join('\n') }
  }
  return { ok: true, out: lines.join('\n') || 'ок' }
}

export function main() {
  const result = checkSessionBlocks()
  console.log(`${result.ok ? '✓' : '✗'} ${result.out}`)
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = main()
}
