import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LANGS, DEFAULT_LANG, normalizeLang, readLocale, loadLocale, localePayload, translate } from '../i18n.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const ru = JSON.parse(read('locale/ru.json'))
const en = JSON.parse(read('locale/en.json'))

test('языковой пакет ru/en: одинаковые ключи разделов и 20 разделов навигации', () => {
  for (const section of ['labels', 'nav', 'hints']) {
    assert.deepEqual(Object.keys(ru.ui[section]).sort(), Object.keys(en.ui[section]).sort(), section)
  }
  assert.equal(Object.keys(ru.ui.nav).length, 20)
  assert.equal(ru.ui.nav.tweaks, 'Пресеты')
  assert.equal(ru.ui.nav.memory, 'Память')
  assert.equal(en.ui.nav.memory, 'Memory')
  assert.notEqual(ru.ui.labels.subtitle, en.ui.labels.subtitle)
  assert.equal(ru.meta.title, en.meta.title)
})

test('normalizeLang/loadLocale: ru по умолчанию и честный фолбэк', () => {
  assert.deepEqual(LANGS, ['ru', 'en'])
  assert.equal(DEFAULT_LANG, 'ru')
  assert.equal(normalizeLang('EN'), 'en')
  assert.equal(normalizeLang('de'), 'ru')
  assert.equal(normalizeLang(''), 'ru')
  const p = localePayload(ROOT, 'en')
  assert.equal(p.schema, 'spiral-i18n/1')
  assert.equal(p.lang, 'en')
  assert.equal(p.exact, true)
  assert.equal(p.fallback, 'ru')
  assert.equal(p.strings.nav.finance, 'Finance')
  const ruP = localePayload(ROOT, 'xx')
  assert.equal(ruP.lang, 'ru')
  assert.equal(ruP.strings.labels.refresh, 'Обновить')
  const fromOtherRoot = localePayload('/nonexistent-root', 'en')
  assert.equal(fromOtherRoot.lang, 'en')
  assert.equal(fromOtherRoot.strings.nav.memory, 'Memory', 'локаль читается относительно модуля, не корня проекта')
})

test('readLocale/translate: отсутствующие ключи — ключ/фолбэк, подстановка параметров', () => {
  const loc = readLocale({ ui: { labels: { hi: 'Привет, {name}' } } }, 'en')
  assert.equal(translate(loc, 'labels', 'hi', { name: 'Мир' }), 'Привет, Мир')
  assert.equal(translate(loc, 'labels', 'missing'), 'missing')
  assert.equal(translate(loc, 'labels', 'hi'), 'Привет, {name}')
  assert.deepEqual(readLocale(null, 'en').labels, {})
})

test('ядро/математика не зависит от языка UI: нет импортов i18n/локалей', () => {
  for (const file of ['../reglament.mjs', '../e620.mjs', '../../spiral-finance/core.mjs', '../../spiral-finance/extras.mjs']) {
    const src = readFileSync(join(ROOT, 'test', file), 'utf8')
    assert.doesNotMatch(src, /from\s+['"][^'"]*i18n|readLocale|localePayload/, file)
  }
  assert.ok(!read('client.js').includes("import("), 'клиент без динамических импортов')
})
