#!/usr/bin/env node
/**
 * Content language (P3): scan markdown/text and store language metadata in a sidecar.
 * Never translates content; core/search remain language-independent.
 *
 * Usage:
 *   node scripts/content-lang.mjs --scan [--root .] [--out .cache/content-lang.json] [--dirs docs,AGENTS.md,infra]
 *   node scripts/content-lang.mjs --check [--out ...]
 *   node scripts/content-lang.mjs --detect <file-or-text>
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkTranslations, detectLanguage, languageSummary, makeTranslationEntry, readLanguageMap, readTranslationMap, scanLanguages, writeLanguageMap, writeTranslationMap } from './lib/content-lang.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = resolve(HERE, '..')

function parseArgs(argv) {
  const out = { scan: false, check: false, detect: '', root: DEFAULT_ROOT, out: '', dirs: 'docs,AGENTS.md,infra', markTranslation: '', translation: '', lang: '', checkTranslations: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--scan') out.scan = true
    else if (a === '--check') out.check = true
    else if (a === '--detect') out.detect = argv[++i] ?? ''
    else if (a === '--root') out.root = resolve(argv[++i] ?? '.')
    else if (a === '--out') out.out = argv[++i] ?? ''
    else if (a === '--dirs') out.dirs = argv[++i] ?? ''
    else if (a === '--mark-translation') out.markTranslation = argv[++i] ?? ''
    else if (a === '--translation') out.translation = argv[++i] ?? ''
    else if (a === '--lang') out.lang = argv[++i] ?? ''
    else if (a === '--check-translations') out.checkTranslations = true
    else { console.error('неизвестный аргумент: ' + a); process.exit(2) }
  }
  return out
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const out = args.out ? resolve(args.out) : join(args.root, '.cache', 'content-lang.json')
  if (args.detect) {
    const isFile = existsSync(args.detect) && statSync(args.detect).isFile()
    const text = isFile ? readFileSync(args.detect, 'utf8') : args.detect
    console.log(JSON.stringify({ source: isFile ? args.detect : 'text', ...detectLanguage(text) }, null, 2))
    return 0
  }
  const tOut = join(args.root, '.cache', 'content-translations.json')
  if (args.markTranslation) {
    if (!args.translation || !args.lang) { console.error('нужны --translation <файл> и --lang <ru|en|zh|mixed|und>'); return 2 }
    const sourceText = readFileSync(resolve(args.root, args.markTranslation), 'utf8')
    const translationText = readFileSync(resolve(args.root, args.translation), 'utf8')
    const entry = makeTranslationEntry({ source: args.markTranslation, translation: args.translation, lang: args.lang, sourceText, translationText })
    const map = readTranslationMap(tOut)
    map.items[args.markTranslation + ' -> ' + args.translation] = entry
    map.markedAt = entry.markedAt
    writeTranslationMap(tOut, map)
    console.log(JSON.stringify({ ok: true, out: tOut, entry }, null, 2))
    return 0
  }
  if (args.checkTranslations) {
    const map = readTranslationMap(tOut)
    const result = checkTranslations(map, args.root)
    console.log(JSON.stringify({ out: tOut, ...result }))
    return result.ok ? 0 : 1
  }
  if (args.scan) {
    const dirs = args.dirs.split(',').map((s) => s.trim()).filter(Boolean)
    const map = scanLanguages(args.root, { dirs })
    writeLanguageMap(out, map)
    console.log(JSON.stringify({ ok: true, out, ...languageSummary(map) }))
    return 0
  }
  if (args.check) {
    const map = readLanguageMap(out)
    const fresh = scanLanguages(args.root, { dirs: args.dirs.split(',').map((s) => s.trim()).filter(Boolean) })
    const drift = []
    const a = map.files || {}
    const b = fresh.files || {}
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!a[key] || !b[key] || a[key].lang !== b[key].lang || a[key].sha1 !== b[key].sha1) drift.push(key)
    }
    console.log(JSON.stringify({ ok: drift.length === 0, out, total: Object.keys(b).length, drift: drift.slice(0, 20) }))
    return drift.length === 0 ? 0 : 1
  }
  console.error('usage: content-lang --scan | --check | --detect <file-or-text>')
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exit(main())
}
export { main, parseArgs }
