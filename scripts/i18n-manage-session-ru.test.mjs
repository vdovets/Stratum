import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  applyFallbackPatch,
  applyTranslations,
  findRussianBlocks,
  hasFallbackPatch,
  missingTranslations,
} from './i18n-manage-session-ru.mjs'

const SELF = new URL('./i18n-manage-session-ru.mjs', import.meta.url).pathname

/**
 * Мини-бандл: два блока `ru` (базовый и словарь консоли) и оба места перевода,
 * которые патч фолбэка переписывает.
 */
const FIXTURE = [
  'window.__ModuleLoader__.load({',
  '\tid: "dsh-manage-session",',
  '\tfactory: (require) => {',
  '\t\tconst base = {',
  '\t\t\tru: {',
  '\t\t\t\t"a": "А",',
  '\t\t\t\t"b": "Б",',
  '\t\t\t},',
  '\t\t\ten: {',
  '\t\t\t\t"a": "A",',
  '\t\t\t},',
  '\t\t};',
  '\t\tconst console_ = {',
  '\t\t\tru: {',
  '\t\t\t\t"c": "В",',
  '\t\t\t\t"d": "Г",',
  '\t\t\t},',
  '\t\t};',
  '\t\tfunction translate(t, key, params) {',
  '\t\t\treturn format(zh$1[key] ?? key, params);',
  '\t\t}',
  '\t\tfunction translate$1(locale, key, params) {',
  '\t\t\tconst template = dictionaries.zh[key] ?? key;',
  '\t\t\treturn format(template, params);',
  '\t\t}',
  '\t\treturn module.exports',
  '\t}',
  '});',
  '',
].join('\n')

const TRANSLATIONS = { c: 'Ц', e: 'Е', f: 'Ё' }

test('findRussianBlocks: находит оба блока и их ключи', () => {
  const blocks = findRussianBlocks(FIXTURE)
  assert.equal(blocks.length, 2)
  assert.deepEqual(blocks[0].keys, ['a', 'b'])
  assert.deepEqual(blocks[1].keys, ['c', 'd'])
})

test('missingTranslations: считает недостающие строки по всем блокам', () => {
  const result = missingTranslations(FIXTURE, TRANSLATIONS)
  assert.deepEqual(result.missing, ['e', 'f'])
  assert.equal(result.known, 1)
  assert.equal(result.total, 3)
})

test('applyTranslations: дописывает каждый блок своим набором недостающих ключей', () => {
  const { text, inserted, blocks } = applyTranslations(FIXTURE, { c: 'Ц', e: 'Е', f: 'Ё "в кавычках"' })
  assert.deepEqual(inserted, ['c', 'e', 'f'])
  assert.deepEqual(blocks.map((block) => block.added), [['c', 'e', 'f'], ['e', 'f']])
  const after = findRussianBlocks(text)
  assert.deepEqual(after[0].keys, ['a', 'b', 'c', 'e', 'f'])
  assert.deepEqual(after[1].keys, ['c', 'd', 'e', 'f'])
  assert.ok(
    text.includes(`${JSON.stringify('f')}: ${JSON.stringify('Ё "в кавычках"')}`),
    'значение должно быть записано через JSON.stringify',
  )
})

test('applyTranslations: повторный прогон ничего не добавляет', () => {
  const once = applyTranslations(FIXTURE, TRANSLATIONS)
  const twice = applyTranslations(once.text, TRANSLATIONS)
  assert.deepEqual(twice.inserted, [])
  assert.equal(twice.text, once.text)
})

test('applyTranslations: бандл без блока ru — ошибка', () => {
  assert.throws(() => applyTranslations('const x = 1\n', TRANSLATIONS), /нет блока/u)
})

test('applyTranslations: дописывает запятую, если словарь закрыт без неё', () => {
  const withoutComma = FIXTURE.replace('\t\t\t\t"d": "Г",\n', '\t\t\t\t"d": "Г"\n')
  assert.notEqual(withoutComma, FIXTURE, 'фикстура должна содержать последнюю строку без запятой')
  const { text, inserted } = applyTranslations(withoutComma, { e: 'Е' })
  assert.deepEqual(inserted, ['e'])
  assert.match(text, /"d": "Г",\n\t\t\t\t"e": "Е",\n\t\t\t\},/u)
  assert.doesNotThrow(() => new Function('window', text), 'результат должен быть синтаксически валидным JS')
})

test('applyFallbackPatch: ставит выбор словаря по языку страницы в оба места перевода', () => {
  assert.equal(hasFallbackPatch(FIXTURE), false)
  const { text, changed } = applyFallbackPatch(FIXTURE)
  assert.equal(changed, true)
  assert.equal(hasFallbackPatch(text), true)
  assert.match(text, /function dshLangDict\(dicts\) \{/u)
  assert.match(text, /const dict = dshLangDict\(dictionaries\$1\);/u)
  assert.match(text, /const dict = dshLangDict\(dictionaries\);/u)
  assert.doesNotMatch(text, /return format\(zh\$1\[key\] \?\? key, params\);/u, 'старый фолбэк убран')
  assert.doesNotThrow(() => new Function('window', text), 'результат должен быть синтаксически валидным JS')
})

test('applyFallbackPatch: повторный прогон не меняет текст', () => {
  const once = applyFallbackPatch(FIXTURE)
  const twice = applyFallbackPatch(once.text)
  assert.equal(twice.changed, false)
  assert.equal(twice.text, once.text)
})

test('CLI: --check на неполном бандле даёт код 1, после --apply — код 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manage-session-i18n-'))
  try {
    const bundle = join(dir, 'client.js')
    const translations = join(dir, 'ru.json')
    writeFileSync(bundle, FIXTURE)
    writeFileSync(translations, JSON.stringify(TRANSLATIONS))

    const checkIncomplete = run([SELF, '--bundle', bundle, '--translations', translations, '--check'])
    assert.equal(checkIncomplete.status, 1)
    assert.match(checkIncomplete.stdout, /не хватало: 2/u)
    assert.match(checkIncomplete.stdout, /фолбэк перевода по языку страницы: нет/u)

    const apply = run([SELF, '--bundle', bundle, '--translations', translations, '--apply'])
    assert.equal(apply.status, 0)
    assert.match(apply.stdout, /дописано: 3/u)
    assert.match(apply.stdout, /фолбэк перевода по языку страницы: добавлен/u)
    assert.match(apply.stdout, /\/plugins\/events/u)

    const checkComplete = run([SELF, '--bundle', bundle, '--translations', translations, '--check'])
    assert.equal(checkComplete.status, 0)
    assert.match(checkComplete.stdout, /не хватало: 0/u)
    assert.ok(readFileSync(bundle, 'utf8').includes('dshLangDict'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI: --no-fallback не трогает переводчик', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manage-session-i18n-'))
  try {
    const bundle = join(dir, 'client.js')
    const translations = join(dir, 'ru.json')
    writeFileSync(bundle, FIXTURE)
    writeFileSync(translations, JSON.stringify(TRANSLATIONS))
    const apply = run([SELF, '--bundle', bundle, '--translations', translations, '--apply', '--no-fallback'])
    assert.equal(apply.status, 0)
    assert.match(apply.stdout, /фолбэк перевода по языку страницы: нет/u)
    assert.doesNotMatch(readFileSync(bundle, 'utf8'), /dshLangDict/u)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI: без --apply файл остаётся прежним', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manage-session-i18n-'))
  try {
    const bundle = join(dir, 'client.js')
    const translations = join(dir, 'ru.json')
    writeFileSync(bundle, FIXTURE)
    writeFileSync(translations, JSON.stringify(TRANSLATIONS))
    const report = run([SELF, '--bundle', bundle, '--translations', translations])
    assert.equal(report.status, 0)
    assert.match(report.stdout, /режим доклада/u)
    assert.equal(readFileSync(bundle, 'utf8'), FIXTURE)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** Запустить CLI и вернуть код и потоки без исключения на ненулевом коде. */
function run(args) {
  try {
    const stdout = execFileSync(process.execPath, args, { encoding: 'utf8' })
    return { status: 0, stdout }
  } catch (error) {
    return { status: error.status ?? 1, stdout: String(error.stdout ?? '') }
  }
}
