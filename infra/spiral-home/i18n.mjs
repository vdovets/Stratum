import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LOCALE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'locale')

export const LANGS = ['ru', 'en']
export const DEFAULT_LANG = 'ru'

export function normalizeLang(value) {
  const v = String(value || '').trim().toLowerCase().slice(0, 2)
  return LANGS.includes(v) ? v : DEFAULT_LANG
}

export function readLocale(raw, lang) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const ui = data.ui && typeof data.ui === 'object' ? data.ui : {}
  return {
    lang: normalizeLang(lang),
    meta: data.meta && typeof data.meta === 'object' ? data.meta : {},
    labels: ui.labels && typeof ui.labels === 'object' ? ui.labels : {},
    nav: ui.nav && typeof ui.nav === 'object' ? ui.nav : {},
    hints: ui.hints && typeof ui.hints === 'object' ? ui.hints : {},
  }
}

export function loadLocale(root, lang) {
  const wanted = normalizeLang(lang)
  let fallback = null
  for (const candidate of [DEFAULT_LANG, ...LANGS]) {
    try {
      const raw = JSON.parse(readFileSync(join(LOCALE_DIR, `${candidate}.json`), 'utf8'))
      const loc = readLocale(raw, candidate)
      if (candidate === DEFAULT_LANG) fallback = loc
      if (candidate === wanted) return { locale: loc, lang: wanted, fallback: DEFAULT_LANG, exact: true, locales: [...LANGS], strings: { labels: loc.labels, nav: loc.nav, hints: loc.hints } }
    } catch { /* следующий язык/фолбэк */ }
  }
  const base = fallback || { lang: DEFAULT_LANG, meta: {}, labels: {}, nav: {}, hints: {} }
  return { locale: base, lang: DEFAULT_LANG, fallback: DEFAULT_LANG, exact: false, locales: [...LANGS], strings: { labels: base.labels, nav: base.nav, hints: base.hints } }
}

export function localePayload(root, lang) {
  const hit = loadLocale(root, lang)
  return {
    ok: true,
    schema: 'spiral-i18n/1',
    lang: hit.lang,
    requested: normalizeLang(lang),
    fallback: hit.fallback,
    exact: hit.exact,
    locales: hit.locales,
    meta: hit.locale.meta,
    strings: hit.strings,
  }
}

export function translate(locale, section, key, params = {}) {
  const loc = locale && typeof locale === 'object' ? locale : {}
  const bag = loc[section] && typeof loc[section] === 'object' ? loc[section] : {}
  const raw = bag[key]
  if (typeof raw !== 'string') return String(key)
  return raw.replace(/\{(\w+)\}/g, (_, name) => (params[name] === undefined ? `{${name}}` : String(params[name])))
}
