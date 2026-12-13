/**
 * @file scripts/portal-sync.test.mjs
 * @role Правило «продукт меняется — страница портала меняется в том же PR»:
 *       какие области ловятся, что считается страницей, как работает обход.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { AREAS, checkPortal, readBypass } from './portal-sync.mjs'

test('продуктовых правок нет — проверка не мешает', () => {
  const res = checkPortal({ files: ['docs/sessions/a.md', 'docs/backlog.md', 'scripts/x.mjs'] })
  assert.equal(res.ok, true)
})

test('код бота без страницы — отказ с подсказкой', () => {
  const res = checkPortal({ files: ['projects/tgbridge/src/tasks.js'] })
  assert.equal(res.ok, false)
  assert.deepEqual(res.areas.map((a) => a.name), ['бот'])
  assert.match(res.areas[0].hint, /Бот/)
})

test('страница обновилась на 1 строку — это ещё не обновление', () => {
  const files = ['projects/tgbridge/src/ui.js', 'docs/portal/bot-features.md']
  assert.equal(checkPortal({ files, stats: { 'docs/portal/bot-features.md': { added: 1 } } }).ok, false)
  assert.equal(checkPortal({ files, stats: { 'docs/portal/bot-features.md': { added: 6 } } }).ok, true)
  assert.equal(checkPortal({ files }).ok, true, 'без статистики глубину не судим (--files, тесты)')
})

test('код бота требует текста «что умеет», а не любой страницы или схемы', () => {
  assert.equal(checkPortal({ files: ['projects/tgbridge/src/tasks.js', 'docs/portal/bot-features.md'] }).ok, true)
  // Схема дополняет страницу, но сама её не заменяет (строже с 12.12).
  for (const page of ['docs/portal/bot-flow.svg', 'docs/portal/guide.md', 'docs/portal/commands.md']) {
    assert.equal(checkPortal({ files: ['projects/tgbridge/src/tasks.js', page] }).ok, false, page)
  }
})

test('бамп версии и CHANGELOG страницу не требуют', () => {
  assert.equal(checkPortal({ files: ['projects/tgbridge/package.json', 'projects/tgbridge/CHANGELOG.md'] }).ok, true)
})

test('нет списка файлов — отказ, а не «чисто»', () => {
  const res = checkPortal({ files: null })
  assert.equal(res.ok, false)
  assert.match(res.reason, /diff|список/)
})

test('чужой файл портала не заменяет страницу области', () => {
  const res = checkPortal({ files: ['projects/tgbridge/src/tasks.js', 'docs/portal/README.md'] })
  assert.equal(res.ok, false, 'README не описывает бота')
})

test('инфраструктура плагинов требует своей страницы', () => {
  assert.equal(checkPortal({ files: ['infra/questions-plugin/src/x.mjs'] }).ok, false)
  assert.equal(checkPortal({ files: ['infra/questions-plugin/src/x.mjs', 'docs/portal/plugins.md'] }).ok, true)
})

test('обход: флаг и маркер в теле PR', () => {
  const files = ['projects/tgbridge/src/tasks.js']
  const byFlag = checkPortal({ files, bypass: 'правка под капотом' })
  assert.equal(byFlag.ok, true)
  assert.equal(byFlag.bypassed, 'правка под капотом')

  const marker = 'текст PR\n\nportal-bypass: правка под капотом\n'
  assert.equal(checkPortal({ files, body: marker }).ok, true)
  assert.equal(checkPortal({ files, body: 'без причины' }).ok, false)
})

test('readBypass: флаг важнее маркера', () => {
  assert.equal(readBypass({ bypass: 'флаг' }), 'флаг')
  assert.equal(readBypass({ body: 'x\nportal-bypass: причина\n' }), 'причина')
  assert.equal(readBypass({ body: 'нет маркера' }), '')
})

test('области описаны один раз — у каждой есть страницы и подсказка', () => {
  for (const area of AREAS) {
    assert.ok(area.pages.length > 0, area.name)
    assert.match(area.hint, /\S/, area.name)
  }
})

test('у каждого проекта в projects/ есть область в AREAS', async () => {
  // Урок Методиста 12.12: гейт, который знает не все проекты, пропускает их молча.
  const { readdirSync } = await import('node:fs')
  const dirs = readdirSync(new URL('../projects', import.meta.url), { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name)
  const covered = (name) => AREAS.some((a) => a.paths.some((p) => p.startsWith('projects/' + name + '/')))
  const missing = dirs.filter((name) => !covered(name))
  assert.deepEqual(missing, [], 'проекты без области: ' + missing.join(', '))
})

test('бэкап: infra/backup требует страницу «Бэкапы», а не «Плагины»', () => {
  const without = checkPortal({ files: ['infra/backup/stratum-offsite.py'] })
  assert.equal(without.ok, false)
  assert.deepEqual(without.areas.map((a) => a.name), ['бэкап'])
  assert.match(without.areas[0].hint, /backup-checks\.md/)
  const withPage = checkPortal({ files: ['infra/backup/stratum-offsite.py', 'docs/backup-checks.md'] })
  assert.equal(withPage.ok, true)
})

test('плагины: infra/<проект> по-прежнему требует страницу плагинов', () => {
  const r = checkPortal({ files: ['infra/questions-plugin/src/x.mjs'] })
  assert.equal(r.ok, false)
  assert.deepEqual(r.areas.map((a) => a.name), ['приёмник и плагины'])
})
