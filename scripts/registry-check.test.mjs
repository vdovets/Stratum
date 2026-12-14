/**
 * @file scripts/registry-check.test.mjs
 * @role Проверка реестра страниц: строки, группы подряд, источники, бюджет корней.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { checkRegistry, readRegistry } from './registry-check.mjs'

function page(over = {}) {
  return { slug: 'x.html', title: 'x', group: 'Панель', source: 'docs/x.md', checked: '2026-12-14', ...over }
}

const stat = () => true
const check = (registry, opts = {}) => checkRegistry({ roots_budget: 7, ...registry }, { root: '/tmp', stat, ...opts })

test('реестр: годная строка проходит', () => {
  const res = check({ groups: ['Панель'], pages: [page()] })
  assert.deepEqual(res.errors, [])
})

test('реестр: повтор slug — ошибка', () => {
  const res = check({ groups: ['Панель'], pages: [page(), page()] })
  assert.ok(res.errors.some((e) => e.includes('повторяется')))
})

test('реестр: группа не объявлена — ошибка', () => {
  const res = check({ groups: ['Панель'], pages: [page({ group: 'Бот' })] })
  assert.ok(res.errors.some((e) => e.includes('не объявлена')))
})

test('реестр: группа идёт не подряд — ошибка', () => {
  const pages = [page({ slug: 'a.html' }), page({ slug: 'b.html', group: 'Бот' }), page({ slug: 'c.html' })]
  const res = check({ groups: ['Панель', 'Бот'], pages })
  assert.ok(res.errors.some((e) => e.includes('не подряд')))
})

test('реестр: checked не дата — ошибка', () => {
  const res = check({ groups: ['Панель'], pages: [page({ checked: '14.12.2026' })] })
  assert.ok(res.errors.some((e) => e.includes('ГГГГ-ММ-ДД')))
})

test('реестр: источник не найден — ошибка', () => {
  const res = check({ groups: ['Панель'], pages: [page({ source: 'docs/missing.md' })] }, { stat: () => false })
  assert.ok(res.errors.some((e) => e.includes('источник не найден')))
})

test('реестр: нет бюджета корней — ошибка', () => {
  const res = checkRegistry({ groups: ['Панель'], pages: [page()] }, { root: '/tmp', stat })
  assert.ok(res.errors.some((e) => e.includes('roots_budget')))
})

test('реестр: бюджет корней — предупреждение, не ошибка', () => {
  const pages = [page({ slug: 'a.html', source: 'docs/portal/index_body.html' }), page({ slug: 'b.html', group: 'Бот', source: 'docs/portal/index_body.html' })]
  const res = check({ groups: ['Панель', 'Бот'], roots_budget: 1, pages })
  assert.deepEqual(res.errors, [])
  assert.ok(res.warnings.some((w) => w.includes('при бюджете 1')))
})

test('реестр: группа объявлена, но пуста — ошибка', () => {
  const res = check({ groups: ['Панель', 'Бот'], pages: [page()] })
  assert.ok(res.errors.some((e) => e.includes('страниц в ней нет')))
})

test('readRegistry: нет файла и не JSON — ошибкой, без исключения', () => {
  const root = mkdtempSync(join(tmpdir(), 'registry-'))
  assert.match(readRegistry(root).error, /нет файла/)
  mkdirSync(join(root, 'docs', 'portal'), { recursive: true })
  writeFileSync(join(root, 'docs', 'portal', 'registry.json'), '{bad')
  assert.match(readRegistry(root).error, /не JSON/)
  writeFileSync(join(root, 'docs', 'portal', 'registry.json'), JSON.stringify({ groups: ['Панель'], pages: [page()] }))
  assert.equal(readRegistry(root).error, null)
  assert.equal(readRegistry(root).registry.pages.length, 1)
})
