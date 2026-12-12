#!/usr/bin/env node
/**
 * Русский словарь для стороннего плагина `dsh-manage-session` (консоль сессий).
 *
 * Зачем. Плагин держит собственные словари и регистрирует их в сервисе локали
 * DSH под пространством имён `dsh-manage-session`. Китайский и английский
 * заполнены целиком, а русский — частично: при установке 2.1.4 не хватало 63
 * строк из 194, и ровно они падали обратно в китайский (вкладки «管理/清理»,
 * «全部», «收藏», «全部收拢», «搜索会话…», подсказки, вся зона очистки и команды
 * скрипта). Этот инструмент дописывает недостающие строки в собранный бандл
 * `lib/client.js` установленного пакета — то есть в тот файл, который отдаётся
 * браузеру как `plugins/dsh-manage-session/client.js`.
 *
 * Почему не патч исходников. В пакете лежит только собранный `lib/`, без
 * сборочного тулчейна (tsdown/tsc нет в профиле), поэтому правка `src/*.ts`
 * не попадёт в рантайм. Патчим бандл и проверяем результат тестом.
 *
 * Границы.
 *  - По умолчанию — только доклад (`--check`/без флагов): файл не меняется.
 *  - `--apply` пишет атомарно (временный файл + rename): у пакета в профиле
 *    жёсткие ссылки из pnpm-store, правка на месте испортила бы стор, а rename
 *    подменяет inode и оставляет стор целым.
 *  - После `--apply` хост сам замечает правку: `@deepseek-ai/dsh-client-hmr`
 *    сравнивает mtime/ctime/size бандла, пересчитывает `rev` и отдаёт его в
 *    поток `/plugins/events`; открытая вкладка подхватывает бандл сама, а если
 *    нет — достаточно `F5`. Перезапуск DSH нужен только если правка не видна
 *    после перезагрузки страницы.

 *  - Обновление пакета вернёт исходный словарь — инструмент запускают снова
 *    и сверяют цифры (`--check`).
 *
 * Использование:
 *   node scripts/i18n-manage-session-ru.mjs                 # доклад по установленному профилю
 *   node scripts/i18n-manage-session-ru.mjs --check         # то же, код 1 если строк не хватает
 *   node scripts/i18n-manage-session-ru.mjs --apply         # дописать словарь (вкладка подхватит сама, иначе F5)
 *   node scripts/i18n-manage-session-ru.mjs --bundle /tmp/client.js --apply   # на копии
 *   node scripts/i18n-manage-session-ru.mjs --profile web --json
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

/** Файл с недостающими русскими строками (ключ → текст). */
export const DEFAULT_TRANSLATIONS_PATH = join(SCRIPT_DIR, 'i18n', 'dsh-manage-session.ru.json')

/** Профиль DSH по умолчанию и корень установки. */
const DEFAULT_PROFILE = 'web'

/** Строка, с которой начинается словарь `ru` в собранном бандле. */
const RU_BLOCK_START = /^(\s*)ru: \{$/

/** Строка-ключ словаря: `"key": "значение",`. */
const ENTRY_KEY = /^\s*"((?:[^"\\]|\\.)*)":/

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

/** Путь к бандлу установленного плагина в профиле DSH. */
export function defaultBundlePath({ dshHome = process.env.DSH_HOME ?? '/root/.dsh', profile = DEFAULT_PROFILE } = {}) {
  return join(dshHome, 'profiles', profile, 'node_modules', 'dsh-manage-session', 'lib', 'client.js')
}

/** Разбор аргументов командной строки. */
function parseArgs(argv) {
  const options = { check: false, apply: false, json: false, bundle: undefined, profile: DEFAULT_PROFILE, dshHome: undefined, translations: DEFAULT_TRANSLATIONS_PATH }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--check') options.check = true
    else if (arg === '--apply') options.apply = true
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
    'Использование: node scripts/i18n-manage-session-ru.mjs [--check|--apply] [--bundle <файл>] [--profile <имя>] [--json]',
    '',
    '  --check     ничего не писать; код 1, если строк не хватает',
    '  --apply     дописать недостающие строки в бандл плагина',
    '  --bundle    явный путь к lib/client.js (например, копия для проверки)',
    '  --profile   профиль DSH (по умолчанию web)',
    '  --dsh-home  корень DSH (по умолчанию $DSH_HOME или /root/.dsh)',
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
  const text = readFileSync(bundlePath, 'utf8')
  const before = missingTranslations(text, translations)

  let inserted = []
  if (options.apply && before.missing.length > 0) {
    const patched = applyTranslations(text, translations)
    const temporary = `${bundlePath}.i18n-${process.pid}.tmp`
    writeFileSync(temporary, patched.text, 'utf8')
    renameSync(temporary, bundlePath)
    inserted = patched.inserted
  }

  const after = missingTranslations(readFileSync(bundlePath, 'utf8'), translations)
  const report = {
    bundle: bundlePath,
    translations: resolve(options.translations),
    total: before.total,
    presentBefore: before.known,
    missingBefore: before.missing,
    inserted,
    missingAfter: after.missing,
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else {
    process.stdout.write(`бандл: ${report.bundle}\n`)
    process.stdout.write(`строк в русском словаре: ${report.total}\n`)
    process.stdout.write(`уже было: ${report.presentBefore}\n`)
    process.stdout.write(`не хватало: ${report.missingBefore.length}${report.missingBefore.length === 0 ? '' : ` (${report.missingBefore.join(', ')})`}\n`)
    if (inserted.length > 0) {
      process.stdout.write(`дописано: ${inserted.length}\n`)
      process.stdout.write('хост пересчитает rev и отдаст его через /plugins/events: вкладка подхватит сама, иначе F5\n')
    } else if (options.apply) {
      process.stdout.write('дописывать нечего: словарь уже полный\n')
    } else {
      process.stdout.write('режим доклада: файл не изменён (для правки — --apply)\n')
    }
    if (report.missingAfter.length > 0 && options.apply) process.stdout.write(`осталось не восполнено: ${report.missingAfter.join(', ')}\n`)
  }

  if (after.missing.length > 0 && (options.check || options.apply)) process.exit(1)
}

// CLI запускается только при прямом вызове: тесты импортируют чистые функции.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
