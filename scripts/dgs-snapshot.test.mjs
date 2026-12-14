import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Страж слепка под Windows: скрипт обязан (1) читаться PowerShell 5.1 —
// с UTF-8 BOM, (2) не читать и не печатать секреты (cordis.patch.yml,
// credentials, .env), (3) давать факты по осям: профили, плагины, скиллы.

const here = path.dirname(fileURLToPath(import.meta.url))
const scriptPath = path.join(here, 'dgs-snapshot.ps1')
const script = await readFile(scriptPath, 'utf8')
const bytes = await readFile(scriptPath)

test('snapshot script starts with a UTF-8 BOM for PowerShell 5.1', () => {
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf])
})

test('snapshot script does not read or print secret files', () => {
  assert.doesNotMatch(script, /cordis\.patch\.yml/i, 'профиль пишется как есть — его читать нельзя')
  assert.doesNotMatch(script, /\.credentials/i, 'credential-файлы не читаются')
  assert.doesNotMatch(script, /\.env\b/i, 'файлы .env не читаются')
  assert.doesNotMatch(script, /token|secret|password/i, 'в слепок не попадают слова-секреты')
})

test('snapshot script prints the facts the parity map needs', () => {
  for (const key of ['профилей', 'плагины', 'скиллы', 'dgs версия']) {
    assert.ok(script.includes(key), `в слепке нет строки «${key}»`)
  }
  assert.match(script, /\.dsh['\\]|\.dsh"/, 'должен смотреть в каталог .dsh')
  assert.match(script, /package\.json/, 'имена и версии плагинов — из package.json профиля')
})

test('snapshot script documents a one-line invocation', () => {
  const example = script.split('\n').find((line) => line.includes('EXAMPLE'))
  assert.ok(example, 'нет строки EXAMPLE')
  const cmd = script.split('\n').slice(script.split('\n').indexOf(example) + 1)[0]
  assert.match(cmd.trim(), /^powershell .+ -File scripts\\dgs-snapshot\.ps1/, 'запуск — одной строкой PowerShell')
})
