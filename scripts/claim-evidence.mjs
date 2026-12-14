#!/usr/bin/env node
/**
 * @file scripts/claim-evidence.mjs
 * @role Утверждение о состоянии требует доказательства рядом (решение 0023):
 *       если изменённый документ говорит «применено», «вынесено», "работает" или
 *       «выложено», в том же файле должна быть строка «проверено:».
 *       Молчащая проза — ровно та причина, по которой за день трижды писали
 *       «вынесено» над сервером, где ничего не было (S-2026-12-0093).
 *
 * @usage node scripts/claim-evidence.mjs --files a.md,b.md [--json]
 * @exports checkClaims
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CLAIM = /(применено|вынесено|выложено|работает\b|запущено)/i
const EVIDENCE = /проверено\s*:/i

/** Файлы-кандидаты проверяются по словам-утверждениям; есть доказательство — чисто. */
export function checkClaims(files = [], { read: readFile = (p) => readFileSync(p, 'utf8') } = {}) {
  const warnings = []
  const errors = []
  for (const file of files) {
    if (!String(file).endsWith('.md')) continue
    let text = ''
    try { text = readFile(file) } catch { continue }
    if (!CLAIM.test(text)) continue
    if (EVIDENCE.test(text)) continue
    const line = text.split('\n').findIndex((row) => CLAIM.test(row)) + 1
    warnings.push(`${file}:${line}: утверждение о состоянии («${(text.split('\n')[line - 1] || '').trim().slice(0, 60)}») без строки «проверено:» — добавьте команду и дату прогона (0023)`)
  }
  return { errors, warnings, checked: files.length }
}

function main(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--files')
  const files = i >= 0 && argv[i + 1] ? argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean) : []
  const verdict = checkClaims(files.map((f) => resolve(process.cwd(), f)))
  if (argv.includes('--json')) console.log(JSON.stringify(verdict, null, 2))
  else {
    for (const problem of verdict.errors) console.error('ошибка: ' + problem)
    for (const note of verdict.warnings) console.log('замечание: ' + note)
    if (!verdict.warnings.length) console.log(`утверждения о состоянии: чисто (${verdict.checked} файлов)`)
  }
  return verdict.errors.length ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main())
