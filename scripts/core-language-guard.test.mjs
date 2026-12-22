import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scanCore } from './core-language-guard.mjs'

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-lang-'))
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  return root
}

test('scanCore: чистое ядро проходит', () => {
  const root = fixture({ 'a.mjs': 'export const sum = (a, b) => a + b\n' })
  const r = scanCore(root, ['a.mjs'])
  assert.equal(r.ok, true)
  assert.equal(r.violations.length, 0)
  assert.equal(r.files, 1)
})

test('scanCore: импорт i18n/locale в ядре — нарушение', () => {
  const root = fixture({
    'a.mjs': "import { localePayload } from './i18n.mjs'\nexport const x = ctx.locale\n",
  })
  const r = scanCore(root, ['a.mjs'])
  assert.equal(r.ok, false)
  assert.deepEqual(r.violations.map((v) => v.rule).sort(), ['ctx-locale', 'i18n-import', 'locale-payload', 'locale-property'])
})

test('scanCore: отсутствующий файл — ошибка', () => {
  const root = fixture({})
  const r = scanCore(root, ['missing.mjs'])
  assert.equal(r.ok, false)
  assert.deepEqual(r.missing, ['missing.mjs'])
})
