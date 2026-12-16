#!/usr/bin/env node
/**
 * @file scripts/software-first-check.mjs
 * @role Страж правила R-26 «сначала софт, ИИ — только для анализа»:
 *       проверяет запись правила в docs/no-ai-first.md, AGENTS.md, снимке
 *       глобального AGENTS и реестре R-26, а также реальные софт-читалки
 *       (pdf-text, image-info --ocr, web-text с предупреждением JS).
 * @usage node scripts/software-first-check.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function read(root, rel, errors) {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf8')
  } catch {
    errors.push(`нет файла: ${rel}`)
    return ''
  }
}

export function checkSoftwareFirst(root = ROOT) {
  const errors = []

  const doc = read(root, 'docs/no-ai-first.md', errors)
  for (const needle of [
    'Правило R-26',
    'сначала софт',
    'ИИ — только для анализа',
    'scripts/pdf-text.mjs',
    'scripts/image-info.mjs',
    'scripts/web-text.mjs',
    'JS-страницу',
    'read_image',
    'tesseract',
  ]) {
    if (!doc.includes(needle)) errors.push(`docs/no-ai-first.md: нет «${needle}»`)
  }

  const agents = read(root, 'AGENTS.md', errors)
  for (const needle of ['pdf-text.mjs', 'image-info.mjs --ocr', 'web-text.mjs', 'ИИ — только для анализа/смысла', 'tesseract', 'read_image']) {
    if (!agents.includes(needle)) errors.push(`AGENTS.md: нет «${needle}»`)
  }

  const globalSnapshot = read(root, 'docs/agents-global.md', errors)
  if (!globalSnapshot.includes('Сначала софт, ИИ — только для анализа') || !globalSnapshot.includes('read_image') || !globalSnapshot.includes('tesseract')) {
    errors.push('docs/agents-global.md: нет строки правила R-26 (снимок отстал от глобального AGENTS)')
  }

  const rulesRaw = read(root, 'docs/rules/registry.json', errors)
  if (rulesRaw) {
    try {
      const rules = JSON.parse(rulesRaw).rules || []
      const rule = rules.find((r) => r.id === 'R-26')
      if (!rule) errors.push('docs/rules/registry.json: нет R-26')
      else {
        if (!String(rule.rule || '').includes('сначала софт')) errors.push('R-26: текст правила без «сначала софт»')
        if (rule.doc !== 'docs/no-ai-first.md') errors.push('R-26: doc должен быть docs/no-ai-first.md')
        if (rule.check !== 'scripts/software-first-check.mjs') errors.push('R-26: check должен быть scripts/software-first-check.mjs')
        if (rule.kind !== 'script') errors.push('R-26: kind должен быть script')
      }
    } catch {
      errors.push('docs/rules/registry.json: не разбирается как JSON')
    }
  }

  const pdf = read(root, 'scripts/pdf-text.mjs', errors)
  if (pdf && !/pdf/i.test(pdf)) errors.push('scripts/pdf-text.mjs: не похож на читалку PDF')

  const image = read(root, 'scripts/image-info.mjs', errors)
  if (image && (!image.includes('--ocr') || !image.includes('tesseract'))) {
    errors.push('scripts/image-info.mjs: нет OCR-ветки (--ocr/tesseract)')
  }

  const web = read(root, 'scripts/web-text.mjs', errors)
  if (web && (!web.includes('jsLikely') || !web.includes('web-text: возможно, контент рисуется JS'))) {
    errors.push('scripts/web-text.mjs: нет реального JS-предупреждения')
  }

  const ocr = read(root, 'scripts/install-ocr.sh', errors)
  for (const needle of ['tesseract-ocr', '--rollback', 'ocr-dpkg.before']) {
    if (ocr && !ocr.includes(needle)) errors.push(`scripts/install-ocr.sh: нет «${needle}»`)
  }

  return errors
}

function main() {
  const errors = checkSoftwareFirst(ROOT)
  if (errors.length) {
    for (const error of errors) console.error('✗ ' + error)
    console.error('правило R-26: см. docs/no-ai-first.md и docs/rules/registry.json')
    process.exit(1)
  }
  console.log('software-first: правило R-26 на месте (docs, AGENTS, глобальный снимок, реестр, читалки)')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
