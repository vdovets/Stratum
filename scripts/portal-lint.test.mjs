/**
 * @file scripts/portal-lint.test.mjs
 * @role Локальный линт источников портала без python: ловит пропавшие файлы,
 *       пустые разделы страницы бота, битую схему и висячие источники реестра страниц.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { lintPortal } from './portal-lint.mjs'

function fixture(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'portal-lint-'))
  const put = (rel, text) => {
    const full = join(root, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, text)
  }
  put('docs/portal/bot-features.md', '## Как это работает\n\n## Что умеет\n\n| «Алерты» | x | y |\n\n## Служебные темы\n')
  put('docs/portal/bot-flow.svg', '<svg role="img"><title>x</title></svg>')
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const commands = Array.from({ length: 51 }, (_, i) => `  ['cmd${letters[i % 26]}${letters[Math.floor(i / 26)]}', 'Группа · текст'],`).join('\n')
  put('projects/tgbridge/src/ui.js', 'const BOT_COMMANDS = [\n' + commands + '\n]\n')
  put('docs/portal/registry.json', JSON.stringify({ groups: ['Бот'], pages: [{ slug: 'bot.html', title: 'x', group: 'Бот', source: 'docs/portal/bot-features.md', checked: '2026-12-12' }] }))
  for (const [rel, text] of Object.entries(overrides)) put(rel, text)
  return root
}

test('линт: полный набор источников проходит', () => {
  const res = lintPortal({ root: fixture() })
  assert.deepEqual(res.errors, [])
  assert.equal(res.ok, true)
  assert.ok(res.checked >= 4)
})

test('линт: пропал раздел страницы — ошибка', () => {
  const res = lintPortal({ root: fixture({ 'docs/portal/bot-features.md': '## Что умеет\n' }) })
  assert.equal(res.ok, false)
  assert.ok(res.errors.some((e) => e.includes('Как это работает')))
  assert.ok(res.errors.some((e) => e.includes('Служебные темы')))
})

test('линт: битая схема и висячий источник — ошибки', () => {
  const res = lintPortal({
    root: fixture({
      'docs/portal/bot-flow.svg': '<svg>',
      'docs/portal/registry.json': JSON.stringify({ groups: ['Бот'], pages: [{ slug: 'x.html', title: 'x', group: 'Бот', source: 'docs/portal/missing.md', checked: '2026-12-12' }] }),
    }),
  })
  assert.equal(res.ok, false)
  assert.ok(res.errors.some((e) => e.includes('закрывающего')))
  assert.ok(res.errors.some((e) => e.includes('missing.md')))
})
