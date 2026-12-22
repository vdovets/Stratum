import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkTranslations, detectLanguage, frontmatterLanguage, isSupportedLanguage, languageSummary, makeTranslationEntry, readLanguageMap, readTranslationMap, scanLanguages, writeLanguageMap, writeTranslationMap } from './lib/content-lang.mjs'

test('content-lang: определяет ru/en/zh/mixed/und детерминированно', () => {
  assert.equal(detectLanguage('Привет, это русский текст проекта').lang, 'ru')
  assert.equal(detectLanguage('Hello, this is an English project note').lang, 'en')
  assert.equal(detectLanguage('这是中文项目说明文档').lang, 'zh')
  assert.equal(detectLanguage('Hello привет 你好').lang, 'mixed')
  assert.equal(detectLanguage('12345 ...').lang, 'und')
  assert.equal(isSupportedLanguage('ru'), true)
  assert.equal(isSupportedLanguage('xx'), false)
  const d = detectLanguage('Привет, это русский текст')
  assert.ok(d.confidence > 0.5 && d.counts.ru > 0)
})

test('content-lang: scan пишет sidecar атомарно и считает сводку', () => {
  const root = mkdtempSync(join(tmpdir(), 'content-lang-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'ru.md'), '# Заметка\n\nЭто русская заметка о проекте.\n')
  writeFileSync(join(root, 'docs', 'en.md'), '# Note\n\nThis is an English project note.\n')
  const map = scanLanguages(root, { dirs: ['docs'] })
  assert.equal(map.version, 1)
  assert.equal(map.files['docs/ru.md'].lang, 'ru')
  assert.equal(map.files['docs/en.md'].lang, 'en')
  const out = join(root, '.cache', 'content-lang.json')
  writeLanguageMap(out, map)
  const loaded = readLanguageMap(out)
  assert.equal(loaded.files['docs/ru.md'].lang, 'ru')
  assert.deepEqual(languageSummary(loaded).counts, { ru: 1, en: 1, zh: 0, mixed: 0, und: 0 })
  assert.ok(readFileSync(out, 'utf8').includes('"version": 1'))
})


test('content-lang: frontmatter lang явно задаёт язык и не перетирает детекцию', () => {
  const root = mkdtempSync(join(tmpdir(), 'content-lang-fm-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'fm.md'), '---\nlang: en\ntopic: test\n---\nПривет, это русский текст подписи.\n')
  writeFileSync(join(root, 'docs', 'bad.md'), '---\nlang: xx\n---\nПривет, это русский текст.\n')
  assert.equal(frontmatterLanguage('---\nlang: en\n---\ntext'), 'en')
  assert.equal(frontmatterLanguage('---\nlang: xx\n---\n'), undefined)
  const map = scanLanguages(root, { dirs: ['docs'] })
  assert.equal(map.files['docs/fm.md'].lang, 'en')
  assert.equal(map.files['docs/fm.md'].source, 'frontmatter')
  assert.equal(map.files['docs/fm.md'].confidence, 1)
  assert.equal(map.files['docs/bad.md'].lang, 'ru')
  assert.equal(map.files['docs/bad.md'].source, 'detected')
})

test('content-lang: реестр переводов помечает source/translation и ловит устаревание', () => {
  const root = mkdtempSync(join(tmpdir(), 'content-translations-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'ru.md'), 'Привет, это исходник.\n')
  writeFileSync(join(root, 'docs', 'en.md'), 'Hello, this is translation.\n')
  const entry = makeTranslationEntry({ source: 'docs/ru.md', translation: 'docs/en.md', lang: 'en', sourceText: readFileSync(join(root, 'docs', 'ru.md'), 'utf8'), translationText: readFileSync(join(root, 'docs', 'en.md'), 'utf8') })
  const map = { version: 1, markedAt: entry.markedAt, items: { 'docs/ru.md -> docs/en.md': entry } }
  const out = join(root, '.cache', 'content-translations.json')
  writeTranslationMap(out, map)
  assert.equal(readTranslationMap(out).items['docs/ru.md -> docs/en.md'].lang, 'en')
  assert.equal(checkTranslations(readTranslationMap(out), root).ok, true)
  writeFileSync(join(root, 'docs', 'ru.md'), 'Привет, это изменённый исходник.\n')
  const drift = checkTranslations(readTranslationMap(out), root)
  assert.equal(drift.ok, false)
  assert.deepEqual(drift.stale[0].reasons, ['source'])
})