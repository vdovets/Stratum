/**
 * Content language: detect, scan, and store language metadata without translating.
 * Core/search stays language-independent; the sidecar only records the detected language.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const RE_CYR = /[\u0400-\u04ff]/g
const RE_CJK = /[\u4e00-\u9fff]/g
const RE_LATIN = /[A-Za-z]/g

/** Deterministic script-based detection (no model, no translation). */
export function detectLanguage(text) {
  const s = String(text ?? '')
  const cyr = (s.match(RE_CYR) || []).length
  const cjk = (s.match(RE_CJK) || []).length
  const latin = (s.match(RE_LATIN) || []).length
  const total = cyr + cjk + latin
  if (total === 0) return { lang: 'und', confidence: 0, counts: { ru: 0, en: 0, zh: 0 } }
  const ru = cyr / total
  const en = latin / total
  const zh = cjk / total
  let lang = 'mixed'
  if (ru >= 0.5) lang = 'ru'
  else if (en >= 0.5) lang = 'en'
  else if (zh >= 0.3) lang = 'zh'
  return { lang, confidence: Number(Math.max(ru, en, zh).toFixed(3)), counts: { ru: cyr, en: latin, zh: cjk } }
}

export function isSupportedLanguage(lang) {
  return ['ru', 'en', 'zh', 'mixed', 'und'].includes(String(lang))
}

/** Явный язык из YAML frontmatter (`lang: ru|en|zh|mixed|und`); иначе undefined. */
export function frontmatterLanguage(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, '')
  const fm = s.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!fm) return undefined
  const line = fm[1].match(/^\s*lang\s*:\s*["']?([A-Za-z-]+)["']?\s*$/m)
  if (!line) return undefined
  const lang = line[1].toLowerCase()
  return isSupportedLanguage(lang) ? lang : undefined
}

export function sha1(text) {
  return createHash('sha1').update(String(text)).digest('hex')
}

function walkMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.cache') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walkMarkdown(full, out)
    else if (entry.isFile() && /\.(md|mdx|txt)$/i.test(entry.name)) out.push(full)
  }
  return out
}

/** Scan markdown/text files and return {version, scannedAt, files:{path:{lang,confidence,sha1}}}. */
export function scanLanguages(root, { dirs = ['docs', 'AGENTS.md', 'infra'], maxBytes = 2_000_000 } = {}) {
  const base = resolve(root)
  const files = {}
  const paths = []
  for (const rel of dirs) {
    const full = join(base, rel)
    if (!existsSync(full)) continue
    const st = statSync(full)
    if (st.isDirectory()) paths.push(...walkMarkdown(full))
    else if (st.isFile() && /\.(md|mdx|txt)$/i.test(full)) paths.push(full)
  }
  for (const full of paths.sort()) {
    const st = statSync(full)
    if (st.size > maxBytes) continue
    const text = readFileSync(full, 'utf8')
    const declared = frontmatterLanguage(text)
    const detected = detectLanguage(text)
    const lang = declared || detected.lang
    const path = relative(base, full).split('\\').join('/')
    files[path] = { lang, confidence: declared ? 1 : detected.confidence, source: declared ? 'frontmatter' : 'detected', ...(declared ? { declared } : {}), sha1: sha1(text), bytes: st.size }
  }
  return { version: 1, scannedAt: new Date().toISOString(), files }
}

export function readLanguageMap(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (data && data.version === 1 && data.files && typeof data.files === 'object') return data
  } catch { /* нет/битый — пустая карта */ }
  return { version: 1, scannedAt: null, files: {} }
}

/** Atomic write: *.tmp -> rename; no partial sidecar is visible. */
export function writeLanguageMap(file, map) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, JSON.stringify(map, null, 2) + '\n')
  renameSync(tmp, file)
}

/** Реестр переводов: только пометка source->translation с sha1, без автоперевода. */
export function readTranslationMap(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (data && data.version === 1 && data.items && typeof data.items === 'object') return data
  } catch { /* нет/битый — пустой реестр */ }
  return { version: 1, markedAt: null, items: {} }
}

export function writeTranslationMap(file, map) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, JSON.stringify(map, null, 2) + '\n')
  renameSync(tmp, file)
}

/** Собрать запись перевода: языки и sha1 исходника/перевода; автор перевода отмечает вручную. */
export function makeTranslationEntry({ source, translation, lang, sourceText, translationText, markedAt = new Date().toISOString() }) {
  if (typeof source !== 'string' || source === '' || typeof translation !== 'string' || translation === '') throw new Error('нужны source и translation')
  if (!isSupportedLanguage(lang)) throw new Error('неподдерживаемый язык перевода: ' + String(lang))
  if (typeof sourceText !== 'string' || typeof translationText !== 'string') throw new Error('нужны тексты source и translation')
  return { source, translation, lang, sourceSha1: sha1(sourceText), translationSha1: sha1(translationText), markedAt }
}

/** Проверить переводы: файлы на месте, исходник и перевод не изменились после пометки. */
export function checkTranslations(map, root = '.') {
  const missing = []
  const stale = []
  for (const [key, item] of Object.entries(map.items || {})) {
    const sourceFile = resolve(root, item.source)
    const translationFile = resolve(root, item.translation)
    if (!existsSync(sourceFile) || !existsSync(translationFile)) { missing.push(key); continue }
    const sourceText = readFileSync(sourceFile, 'utf8')
    const translationText = readFileSync(translationFile, 'utf8')
    const reasons = []
    if (sha1(sourceText) !== item.sourceSha1) reasons.push('source')
    if (sha1(translationText) !== item.translationSha1) reasons.push('translation')
    if (!isSupportedLanguage(item.lang)) reasons.push('lang')
    if (reasons.length) stale.push({ key, reasons })
  }
  return { ok: missing.length === 0 && stale.length === 0, checked: Object.keys(map.items || {}).length, missing, stale }
}

export function languageSummary(map) {
  const counts = { ru: 0, en: 0, zh: 0, mixed: 0, und: 0 }
  for (const entry of Object.values(map.files || {})) {
    const langKey = entry?.lang && entry.lang in counts ? entry.lang : 'und'
    counts[langKey] += 1
  }
  return { total: Object.values(map.files || {}).length, counts }
}
