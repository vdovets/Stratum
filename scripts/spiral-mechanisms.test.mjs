import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMechanisms, checkMechanisms, REQUIRED } from './spiral-mechanisms.mjs'

const page = (rows) => `# Спираль

## Механизмы Spiral

| Механизм | Где живёт | Чем проверяется | С версии |
|---|---|---|---|
${rows.map((r) => `| ${r} |`).join('\n')}

## Замок публикации
`

const full = REQUIRED.map((title) => `${title} | \`docs/x.md\` | \`scripts/y.mjs\` | до 1.18`)

test('parseMechanisms: строки таблицы без шапки и разделителя', () => {
  const rows = parseMechanisms(page(full))
  assert.equal(rows.length, REQUIRED.length)
  assert.deepEqual(rows.map((r) => r.title), REQUIRED)
})

test('checkMechanisms: все механизмы и файлы на месте — чисто', () => {
  const { errors } = checkMechanisms(page(full), { fileExists: () => true })
  assert.deepEqual(errors, [])
})

test('checkMechanisms: пропавший механизм и несуществующий файл — ошибки', () => {
  const short = full.slice(0, 4)
  const { errors } = checkMechanisms(page(short), { fileExists: () => true })
  assert.equal(errors.length, 2)
  assert.match(errors.join(' '), /Реестр версий/)

  const missingFile = checkMechanisms(page(full), { fileExists: () => false })
  assert.ok(missingFile.errors.some((e) => /файла docs\/x\.md нет/.test(e)))
})

test('checkMechanisms: файл с аргументами в кавычках проверяется', () => {
  const rows = REQUIRED.map((title) => `${title} | \`docs/x.md\` | \`scripts/sessions-index.mjs --check\` | —`)
  const seen = []
  const { errors } = checkMechanisms(page(rows), {
    fileExists: (file) => { seen.push(file); return true },
  })
  assert.deepEqual(errors, [])
  assert.ok(seen.some((file) => file.endsWith('scripts/sessions-index.mjs')), seen.join(','))
})

test('checkMechanisms: страница без раздела — всё отсутствует', () => {
  const { errors, rows } = checkMechanisms('# нет таблицы', { fileExists: () => true })
  assert.equal(rows, 0)
  assert.equal(errors.length, REQUIRED.length)
})
