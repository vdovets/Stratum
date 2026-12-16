#!/usr/bin/env node
/**
 * @file scripts/software-first-check.mjs
 * @role Страж правила R-26 «сначала софт, ИИ — только для анализа»:
 *       проверяет запись правила в docs/no-ai-first.md, AGENTS.md, реестре правил
 *       и наличие софт-читалок (pdf-text, image-info, web-text).
 * @usage node scripts/software-first-check.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function checkSoftwareFirst(root = ROOT) {
  const errors = []
  const read = (rel) => {
    try {
      return fs.readFileSync(path.join(root, rel), 'utf8')
    } catch {
      errors.push(`нет файла: ${rel}`)
      return ''
    }
  }
  const doc = read('docs/no-ai-first.md')
  for (const needle of ['сначала софт', 'только для анализа', 'scripts/pdf-text.mjs', 'scripts/image-info.mjs', 'scripts/web-text.mjs', 'JS']) {
    if (!doc.toLowerCase().includes(needle.toLowerCase())) errors.push(`docs/no-ai-first.md: нет «${needle}»`)
  }
  const agents = read('AGENTS.md')
  for (const needle of ['pdf-text.mjs', 'image-info.mjs', 'web-text.mjs', 'только для анализа']) {
    if (!agents.includes(needle)) errors.push(`AGENTS.md: нет «${needle}»`)
  }
  const rules = read('docs/rules/registry.json')
  if (!/"id"\s*:\s*"R-26"/.test(rules)) errors.push('docs/rules/registry.json: нет R-26')
  for (const rel of ['scripts/pdf-text.mjs', 'scripts/image-info.mjs', 'scripts/web-text.mjs']) read(rel)
  return errors
}

function main() {
  const errors = checkSoftwareFirst(ROOT)
  if (errors.length) {
    for (const error of errors) console.error('✗ ' + error)
    console.error('правило R-26: см. docs/no-ai-first.md и docs/rules/registry.json')
    process.exit(1)
  }
  console.log('software-first: правило R-26 на месте (docs, AGENTS, скрипты)')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
