import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from './catalog-check.mjs'

const ok = (over = {}) => ({ kind: 'plugin', slug: 'dsh-x', title: 'X', summary: 's', doc: 'docs/x.md', ...over })

test('validate: корректная запись проходит', () => {
  assert.deepEqual(validate([ok()], { fileExists: () => true }), [])
})

test('validate: вид, slug, поля и источник проверяются', () => {
  const bad = validate([
    ok({ kind: 'other' }),
    ok({ slug: 'Bad Slug' }),
    ok({ title: '' }),
    ok({ doc: 'docs/missing.md' }),
  ], { fileExists: (file) => file.endsWith('docs/x.md') })
  assert.ok(bad.length >= 4, bad.join(" | "))
  assert.match(bad.join(' '), /неизвестный вид/)
  assert.match(bad.join(' '), /slug не по формату/)
  assert.match(bad.join(' '), /нет поля title/)
  assert.match(bad.join(' '), /источника docs\/missing.md нет/)
})

test('validate: дубль вида и slug ловится', () => {
  const dup = validate([ok(), ok()], { fileExists: () => true })
  assert.ok(dup.some((e) => /дубль plugin\/dsh-x/.test(e)))
})

test('validate: entries не массив — ошибка', () => {
  assert.deepEqual(validate(null), ['каталог: entries должен быть массивом'])
})
