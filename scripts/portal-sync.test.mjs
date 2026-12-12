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

test('код бота и любая из его страниц — проходит', () => {
  for (const page of ['docs/portal/bot-features.md', 'docs/portal/bot-flow.svg', 'docs/portal/guide.md', 'docs/portal/commands.md']) {
    const res = checkPortal({ files: ['projects/tgbridge/src/tasks.js', page] })
    assert.equal(res.ok, true, page)
  }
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
