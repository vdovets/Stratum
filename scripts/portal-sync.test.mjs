/**
 * @file scripts/portal-sync.test.mjs
 * @role Правило «продукт меняется — страница портала меняется в том же PR»:
 *       какие области ловятся, что считается страницей, как работает обход.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { AREAS, changedFiles, checkPortal, readBypass, uncommittedPortalFiles, workingTreeFiles } from './portal-sync.mjs'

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

test('страница без нужных разделов не считается обновлением', () => {
  const files = ['projects/tgbridge/src/ui.js', 'docs/portal/bot-features.md']
  const empty = { 'docs/portal/bot-features.md': '## Что умеет\n' + '\n'.repeat(10) }
  assert.equal(checkPortal({ files, contents: empty }).ok, false, 'пустые строки — не смысл')
  const full = { 'docs/portal/bot-features.md': '## Что умеет\nтекст\n## Как это работает\nтекст' }
  assert.equal(checkPortal({ files, contents: full }).ok, true)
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

test('таймеры и панели отделены от плагинов', () => {
  const task = ['infra/tasks/tasks-status.py']
  assert.equal(checkPortal({ files: task }).ok, false, 'без README раздела — отказ')
  assert.equal(checkPortal({ files: [...task, 'docs/tasks/README.md'] }).ok, true)
  assert.equal(checkPortal({ files: ['infra/questions-plugin/x.js', 'docs/tasks/README.md'] }).ok, false,
    'README задач не закрывает плагин')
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

test('каждый каталог infra/ принадлежит какой-то области', async () => {
  const { readdirSync } = await import('node:fs')
  const dirs = readdirSync(new URL('..', import.meta.url)).length >= 0
    ? readdirSync(new URL('../infra', import.meta.url), { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => e.name)
    : []
  const covered = (name) => AREAS.some((a) => a.paths.some((p) => p === 'infra/' + name + '/'))
  const missing = dirs.filter((name) => !covered(name))
  assert.deepEqual(missing, [], 'каталоги без области: ' + missing.join(', '))
})

test('portal-page: автор называет страницу явно — классификатор не гадает', async () => {
  const { checkPortal } = await import('./portal-sync.mjs')
  const files = ['infra/dsh/docker-compose.yml', 'docs/portal/memory.md']
  const byMarker = checkPortal({ files, body: 'portal-page: docs/portal/memory.md' })
  assert.equal(byMarker.ok, true)
  assert.match(byMarker.reason, /страница названа явно/)

  const markerNotInDiff = checkPortal({ files: ['infra/dsh/docker-compose.yml'], body: 'portal-page: docs/portal/memory.md' })
  assert.equal(markerNotInDiff.ok, false, 'маркер без страницы в диффе не спасает')
})

test('рабочее дерево: незакоммиченные и новые файлы docs/portal видны гейту', () => {
  const status = ' M docs/portal/spiral.md\n?? docs/portal/new-page.md\n M scripts/portal-sync.mjs\n'
  const git = (args) => args[0] === 'status' ? status : (args[1] === '--name-only' ? 'scripts/x.mjs\n' : '')
  assert.deepEqual(workingTreeFiles({ git }), ['docs/portal/spiral.md', 'docs/portal/new-page.md', 'scripts/portal-sync.mjs'])
  assert.deepEqual(uncommittedPortalFiles({ git }), ['docs/portal/spiral.md', 'docs/portal/new-page.md'])
  const files = changedFiles({ base: 'origin/main', git })
  assert.ok(files.includes('scripts/x.mjs'))
  assert.ok(files.includes('docs/portal/new-page.md'))
})

test('только источники портала — отдельная причина, а не «продуктовых правок нет»', () => {
  const res = checkPortal({ files: ['docs/portal/spiral.md'] })
  assert.equal(res.ok, true)
  assert.match(res.reason, /источники портала/)
})

test('rename старого файла docs/portal не теряется', () => {
  const git = (args) => args[0] === 'status' ? 'R  docs/portal/spiral.md -> docs/spiral.md\n' : ''
  assert.deepEqual(workingTreeFiles({ git }), ['docs/portal/spiral.md', 'docs/spiral.md'])
  assert.deepEqual(uncommittedPortalFiles({ git }), ['docs/portal/spiral.md'])
})

test('карта знаний: скрипт требует обновления карты, сама карта считается страницей knowledge.html', () => {
  const area = AREAS.find((a) => a.name === 'карта знаний')
  assert.ok(area, 'область «карта знаний» есть в AREAS')
  assert.equal(area.selfPage, true, 'особый случай — явный selfPage, а не minLines:0')
  assert.ok(area.paths.some((p) => p.startsWith('scripts/')), 'в области есть скрипт-генератор')
  assert.ok(area.pages.every((p) => area.paths.includes(p)), 'страница карты входит в пути области')
  const scriptFile = area.paths.find((p) => p.startsWith('scripts/'))
  const mapFile = area.pages[0]

  const scriptOnly = checkPortal({ files: [scriptFile] })
  assert.equal(scriptOnly.ok, false, 'правка скрипта без карты — отказ')
  assert.deepEqual(scriptOnly.areas.map((a) => a.name), ['карта знаний'])

  const mapOnly = checkPortal({ files: [mapFile] })
  assert.equal(mapOnly.ok, true, 'docs-PR только с картой не ломается')
  assert.match(mapOnly.reason, /страницы обновлены: карта знаний/)

  const together = checkPortal({
    files: [scriptFile, mapFile],
    stats: { [mapFile]: { added: 1 } },
  })
  assert.equal(together.ok, true)
  const shallow = checkPortal({
    files: [scriptFile, mapFile],
    stats: { [mapFile]: { added: 0 } },
  })
  assert.equal(shallow.ok, true, 'карта — сама страница: удаление строки не ложно-красное')
})


test('шина событий: portal-sync видит scripts/lib/spiral-events.mjs и scripts/spiral-event.mjs', () => {
  const res = checkPortal({ files: ['scripts/spiral-event.mjs'] })
  assert.equal(res.ok, false)
  assert.deepEqual(res.areas.map((a) => a.name), ['шина событий'])
  assert.equal(checkPortal({ files: ['scripts/spiral-event.mjs', 'docs/portal/spiral.md'] }).ok, true)
  assert.equal(checkPortal({ files: ['scripts/lib/spiral-events.mjs', 'docs/portal/spiral.md'] }).ok, true)
})
