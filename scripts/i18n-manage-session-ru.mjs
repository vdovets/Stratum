#!/usr/bin/env node
/**
 * Русский язык для стороннего плагина `dsh-manage-session` (консоль сессий).
 *
 * Зачем. Плагин держит собственные словари и рисует текст по двум путям:
 *  - через сервис локали DSH (пространство имён `dsh-manage-session`);
 *  - напрямую из словаря, а при промахе — из встроенного китайского.
 *
 * Две беды 2.1.4, из-за которых страница оставалась китайской:
 *  1. В русском словаре не хватало 63 строк из 194 (вкладки, фильтры, поиск,
 *     подсказки, зона очистки) — они падали в китайский.
 *  2. Словарь консоли вызывается как `translate(void 0, key)`, то есть перевод
 *     хоста не запрашивается вообще, и любой промах уходит во встроенный
 *     китайский. Русские строки в пакете есть, но до экрана не доходили.
 *
 * Что делает инструмент:
 *  - дописывает недостающие русские строки во все блоки `ru` бандла;
 *  - ставит вспомогательную `dshLangDict()` и переключает оба пути перевода на
 *    словарь языка страницы (`document.documentElement.lang`), а китайский
 *    оставляет последним запасным.
 *
 * Почему патч бандла, а не исходников. В пакете есть `src/`, но нет сборочного
 * тулчейна (tsdown/tsc в профиле отсутствуют) — правка `src/*.ts` в рантайм не
 * попадёт. Патчим `lib/client.js`, то есть ровно тот файл, который отдаётся
 * браузеру как `plugins/dsh-manage-session/client.js`.
 *
 * Границы.
 *  - По умолчанию — только доклад: файл не меняется.
 *  - `--apply` пишет атомарно (временный файл + rename): у пакета в профиле
 *    жёсткие ссылки из pnpm-store, правка на месте испортила бы стор.
 *  - После `--apply` хост сам замечает правку: `@deepseek-ai/dsh-client-hmr`
 *    сравнивает mtime/ctime/size, пересчитывает `rev` и отдаёт его в поток
 *    `/plugins/events`; открытая вкладка подхватывает бандл сама, иначе — `F5`.
 *  - Обновление пакета вернёт исходный файл — прогнать `--check` и повторить
 *    `--apply`.
 *
 * Использование:
 *   node scripts/i18n-manage-session-ru.mjs                 # доклад по установленному профилю
 *   node scripts/i18n-manage-session-ru.mjs --check         # то же, код 1 если чего-то не хватает
 *   node scripts/i18n-manage-session-ru.mjs --apply         # словарь + фолбэк по языку страницы
 *   node scripts/i18n-manage-session-ru.mjs --apply --no-fallback   # только словарь
 *   node scripts/i18n-manage-session-ru.mjs --bundle /tmp/client.js --apply   # на копии
 *   node scripts/i18n-manage-session-ru.mjs --profile web --json
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

/** Файл с недостающими русскими строками (ключ → текст). */
export const DEFAULT_TRANSLATIONS_PATH = join(SCRIPT_DIR, 'i18n', 'dsh-manage-session.ru.json')

/** Профиль DSH по умолчанию. */
const DEFAULT_PROFILE = 'web'

/** Строка, с которой начинается словарь `ru` в собранном бандле. */
const RU_BLOCK_START = /^(\s*)ru: \{$/

/** Строка-ключ словаря: `"key": "значение",`. */
const ENTRY_KEY = /^\s*"((?:[^"\\]|\\.)*)":/

/** Имя вспомогательной функции — одновременно маркер того, что патч фолбэка стоит. */
const FALLBACK_HELPER = 'dshLangDict'

/** Блок, на который опирается патч фолбэка: `translate` (оболочка панели). */
const FALLBACK_ANCHOR_FUNCTION = '\t\tfunction translate(t, key, params) {'

/** Строка фолбэка в `translate` — падение в китайский словарь базы. */
const FALLBACK_ANCHOR_BASE = '\t\t\treturn format(zh$1[key] ?? key, params);'

/** Строка фолбэка в `translate$1` — падение в китайский словарь консоли. */
const FALLBACK_ANCHOR_MANAGE = '\t\t\tconst template = dictionaries.zh[key] ?? key;'

/**
 * Найти все блоки `ru: { ... }` в бандле.
 *
 * Разбор строчный, а не по AST: в словаре значения — только строки, поэтому
 * фигурные скобки внутри `{n}` не ломают поиск закрывающей строки.
 * @param {string} text - Собранный бандл плагина.
 * @returns {{ start: number, end: number, indent: string, keys: string[] }[]} Блоки в порядке файла.
 */
export function findRussianBlocks(text) {
  const lines = text.split('\n')
  const blocks = []
  for (let index = 0; index < lines.length; index += 1) {
    const opening = RU_BLOCK_START.exec(lines[index])
    if (opening === null) continue
    const indent = opening[1]
    let end = -1
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      if (lines[cursor] === `${indent}},` || lines[cursor] === `${indent}}`) {
        end = cursor
        break
      }
    }
    if (end === -1) continue
    const keys = []
    for (let cursor = index + 1; cursor < end; cursor += 1) {
      const key = ENTRY_KEY.exec(lines[cursor])
      if (key !== null) keys.push(key[1])
    }
    blocks.push({ start: index, end, indent, keys })
    index = end
  }
  return blocks
}

/**
 * Дописать недостающие строки во все блоки `ru`.
 *
 * Почему во все: в бандле несколько словарей — базовый (оболочка панели и
 * карточка настроек), служебный маленький и словарь консоли. Хост видит их
 * объединёнными, но панель и таблица сессий листают свой словарь напрямую,
 * поэтому ключ, дописанный только в один блок, в другом снова упадёт
 * в китайский. Дубликаты между словарями безвредны: объединение их схлопывает.
 * @param {string} text - Исходный бандл.
 * @param {Record<string, string>} translations - Недостающие строки.
 * @returns {{ text: string, inserted: string[], blocks: { blockIndex: number, added: string[] }[] }} Результат склейки.
 */
export function applyTranslations(text, translations) {
  const blocks = findRussianBlocks(text)
  if (blocks.length === 0) throw new Error('в бандле нет блока "ru: {" — это не dsh-manage-session?')
  let lines = text.split('\n')
  const inserted = new Set()
  const report = []

  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]
    const present = new Set(block.keys)
    const missing = Object.entries(translations).filter(([key]) => !present.has(key))
    if (missing.length === 0) {
      report.unshift({ blockIndex: index, added: [] })
      continue
    }
    const firstEntry = lines.slice(block.start + 1, block.end).find((line) => ENTRY_KEY.test(line))
    const entryIndent = firstEntry === undefined ? `${block.indent}\t` : /^\s*/u.exec(firstEntry)[0]
    const added = missing.map(([key, value]) => `${entryIndent}${JSON.stringify(key)}: ${JSON.stringify(value)},`)
    // Последняя строка перед закрытием может быть без запятой (в исходном
    // словаре так закрыт базовый блок) — иначе вставка даёт синтаксическую ошибку.
    let last = block.end - 1
    while (last > block.start && lines[last].trim() === '') last -= 1
    if (last > block.start && !/[,\{]$/u.test(lines[last].trimEnd())) lines[last] = `${lines[last]},`
    lines = [...lines.slice(0, block.end), ...added, ...lines.slice(block.end)]
    for (const [key] of missing) inserted.add(key)
    report.unshift({ blockIndex: index, added: missing.map(([key]) => key) })
  }

  return { text: lines.join('\n'), inserted: Object.keys(translations).filter((key) => inserted.has(key)), blocks: report }
}

/**
 * Какие из переводов уже есть в бандле (по всем блокам `ru`).
 * @param {string} text - Собранный бандл.
 * @param {Record<string, string>} translations - Словарь.
 * @returns {{ missing: string[], total: number, known: number }} Недостающие ключи и счётчики.
 */
export function missingTranslations(text, translations) {
  const known = new Set(findRussianBlocks(text).flatMap((block) => block.keys))
  const wanted = Object.keys(translations)
  return {
    missing: wanted.filter((key) => !known.has(key)),
    total: wanted.length,
    known: wanted.length - wanted.filter((key) => !known.has(key)).length,
  }
}

/**
 * Стоит ли уже патч фолбэка.
 * @param {string} text - Собранный бандл.
 * @returns {boolean} true, если вспомогательная функция уже вставлена.
 */
export function hasFallbackPatch(text) {
  return text.includes(`function ${FALLBACK_HELPER}(`)
}

/**
 * Переключить оба пути перевода на словарь языка страницы.
 *
 * `translate` (оболочка) при промахе хоста уходил в `zh$1`, `translate$1`
 * (консоль) вообще не спрашивает хост — `void 0` на месте переводчика — и уходил
 * в `dictionaries.zh`. Обе строки меняем на выбор словаря по
 * `document.documentElement.lang`; китайский остаётся последним запасным.
 * @param {string} text - Исходный бандл.
 * @returns {{ text: string, changed: boolean }} Патченный текст и признак правки.
 */
export function applyFallbackPatch(text) {
  if (hasFallbackPatch(text)) return { text, changed: false }
  const lines = text.split('\n')
  const helperAt = lines.indexOf(FALLBACK_ANCHOR_FUNCTION)
  const baseAt = lines.indexOf(FALLBACK_ANCHOR_BASE)
  const manageAt = lines.indexOf(FALLBACK_ANCHOR_MANAGE)
  if (helperAt === -1 || baseAt === -1 || manageAt === -1) {
    throw new Error('не нашёл места перевода в бандле — версия плагина не та?')
  }

  const helper = [
    `\t\t/** Выбор словаря по языку страницы: ru/en/…, китайский — последний запасной. */`,
    `\t\tfunction ${FALLBACK_HELPER}(dicts) {`,
    '\t\t\tconst lang = typeof document !== "undefined" && document.documentElement && document.documentElement.lang ? String(document.documentElement.lang).toLowerCase() : "";',
    '\t\t\tconst primary = lang.split("-")[0];',
    '\t\t\tfor (const candidate of [lang, primary, "en", "zh"]) {',
    '\t\t\t\tif (candidate !== "" && dicts[candidate] !== void 0) return dicts[candidate];',
    '\t\t\t}',
    '\t\t\treturn dicts.zh;',
    '\t\t}',
  ]

  const patched = []
  for (let index = 0; index < lines.length; index += 1) {
    if (index === helperAt) patched.push(...helper)
    if (index === baseAt) {
      patched.push(`\t\t\tconst dict = ${FALLBACK_HELPER}(dictionaries$1);`)
      patched.push('\t\t\treturn format(dict[key] ?? zh$1[key] ?? key, params);')
      continue
    }
    if (index === manageAt) {
      patched.push(`\t\t\tconst dict = ${FALLBACK_HELPER}(dictionaries);`)
      patched.push('\t\t\tconst template = dict[key] ?? dictionaries.zh[key] ?? key;')
      continue
    }
    patched.push(lines[index])
  }

  return { text: patched.join('\n'), changed: true }
}

/** Путь к бандлу установленного плагина в профиле DSH. */
export function defaultBundlePath({ dshHome = process.env.DSH_HOME ?? '/root/.dsh', profile = DEFAULT_PROFILE } = {}) {
  return join(dshHome, 'profiles', profile, 'node_modules', 'dsh-manage-session', 'lib', 'client.js')
}

/** Разбор аргументов командной строки. */
function parseArgs(argv) {
  const options = { check: false, apply: false, fallback: true, json: false, bundle: undefined, profile: DEFAULT_PROFILE, dshHome: undefined, translations: DEFAULT_TRANSLATIONS_PATH }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--check') options.check = true
    else if (arg === '--apply') options.apply = true
    else if (arg === '--no-fallback') options.fallback = false
    else if (arg === '--json') options.json = true
    else if (arg === '--bundle') options.bundle = argv[++index]
    else if (arg === '--profile') options.profile = argv[++index]
    else if (arg === '--dsh-home') options.dshHome = argv[++index]
    else if (arg === '--translations') options.translations = argv[++index]
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`неизвестный аргумент: ${arg}`)
  }
  return options
}

/** Напечатать справку. */
function printHelp() {
  process.stdout.write([
    'Использование: node scripts/i18n-manage-session-ru.mjs [--check|--apply] [--no-fallback] [--bundle <файл>] [--profile <имя>] [--json]',
    '',
    '  --check        ничего не писать; код 1, если чего-то не хватает',
    '  --apply        словарь и (по умолчанию) фолбэк перевода по языку страницы',
    '  --no-fallback  не трогать переводчик, только дополнить словарь',
    '  --bundle       явный путь к lib/client.js (например, копия для проверки)',
    '  --profile      профиль DSH (по умолчанию web)',
    '  --dsh-home     корень DSH (по умолчанию $DSH_HOME или /root/.dsh)',
    '',
  ].join('\n'))
}

/** Точка входа CLI. */
function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exit(2)
  }
  if (options.help) {
    printHelp()
    return
  }
  const bundlePath = resolve(options.bundle ?? defaultBundlePath(options))
  if (!existsSync(bundlePath)) {
    process.stderr.write(`бандл не найден: ${bundlePath}\n`)
    process.exit(2)
  }
  const translations = JSON.parse(readFileSync(resolve(options.translations), 'utf8'))
  const original = readFileSync(bundlePath, 'utf8')
  const before = missingTranslations(original, translations)
  const fallbackBefore = hasFallbackPatch(original)

  let inserted = []
  let fallbackAdded = false
  if (options.apply) {
    let text = original
    if (before.missing.length > 0) {
      const patched = applyTranslations(text, translations)
      text = patched.text
      inserted = patched.inserted
    }
    if (options.fallback && !fallbackBefore) {
      const patched = applyFallbackPatch(text)
      text = patched.text
      fallbackAdded = patched.changed
    }
    if (text !== original) {
      const temporary = `${bundlePath}.i18n-${process.pid}.tmp`
      writeFileSync(temporary, text, 'utf8')
      renameSync(temporary, bundlePath)
    }
  }

  const after = missingTranslations(readFileSync(bundlePath, 'utf8'), translations)
  const fallbackAfter = hasFallbackPatch(readFileSync(bundlePath, 'utf8'))
  const report = {
    bundle: bundlePath,
    translations: resolve(options.translations),
    total: before.total,
    presentBefore: before.known,
    missingBefore: before.missing,
    inserted,
    missingAfter: after.missing,
    fallbackBefore,
    fallbackAdded,
    fallbackAfter,
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else {
    process.stdout.write(`бандл: ${report.bundle}\n`)
    process.stdout.write(`строк в русском словаре: ${report.total}\n`)
    process.stdout.write(`уже было: ${report.presentBefore}\n`)
    process.stdout.write(`не хватало: ${report.missingBefore.length}${report.missingBefore.length === 0 ? '' : ` (${report.missingBefore.join(', ')})`}\n`)
    if (inserted.length > 0) process.stdout.write(`дописано: ${inserted.length}\n`)
    process.stdout.write(`фолбэк перевода по языку страницы: ${fallbackAfter ? (fallbackAdded ? 'добавлен' : 'уже был') : 'нет'}\n`)
    if (inserted.length === 0 && !fallbackAdded) {
      if (!options.apply) process.stdout.write('режим доклада: файл не изменён (для правки — --apply)\n')
      else if (fallbackAfter) process.stdout.write('правки не нужны: словарь полный, фолбэк на месте\n')
    } else {
      process.stdout.write('хост пересчитает rev и отдаст его через /plugins/events: вкладка подхватит сама, иначе F5\n')
    }
    if (after.missing.length > 0 && options.apply) process.stdout.write(`осталось не восполнено: ${after.missing.join(', ')}\n`)
  }

  const incomplete = after.missing.length > 0 || (options.fallback && !fallbackAfter)
  if (incomplete && (options.check || options.apply)) process.exit(1)
}

// CLI запускается только при прямом вызове: тесты импортируют чистые функции.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
