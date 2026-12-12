/**
 * @file scripts/acceptance.test.mjs
 * @role Приёмка до публикации: носитель есть, он не в /tmp, «до кода» не врёт.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptancePath, checkAcceptance, claimsBefore } from './lib/acceptance.mjs'

const card = (line) => `---\ntopic: t\nbranch: fix/x-1\nworktree: .worktrees/x\ndate: 2026-12-13\nguards: логик 1, навигатор 1, методист 1\n---\n# x\n${line}\n`

const stat = (files) => (path) => (Object.prototype.hasOwnProperty.call(files, path) ? files[path] : null)

test('acceptancePath: путь из строки приёмки, null — если пути нет', () => {
  assert.equal(acceptancePath(card('- приёмка: 5 вопросов, носитель — `inbox/acceptance/2026-12-13-x.md`')), 'inbox/acceptance/2026-12-13-x.md')
  assert.equal(acceptancePath(card('- приёмка: 5 вопросов, написаны до кода.')), null)
})

test('claimsBefore: «до» считается, «после» — нет', () => {
  assert.equal(claimsBefore(card('- приёмка: 5 вопросов, написаны до кода.')), true)
  assert.equal(claimsBefore(card('- приёмка: 5 вопросов, написаны после кода.')), false)
})

test('checkAcceptance: носителя нет — ошибка, а не тишина', () => {
  const result = checkAcceptance({
    cardText: card('- приёмка: 5 вопросов, носитель — `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({}),
  })
  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0], /не найден/)
})

test('checkAcceptance: /tmp — ошибка, путь в inbox — ок', () => {
  const tmp = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, `/tmp/accept.md`'),
    stat: stat({ '/tmp/accept.md': 1 }),
  })
  assert.match(tmp.errors.join(' '), /временном каталоге/)
  const inbox = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, носитель — `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [process.cwd() + '/inbox/acceptance/2026-12-13-x.md']: 1 }),
  })
  assert.deepEqual(inbox.errors, [])
})

test('checkAcceptance: «до кода», а файл новее первого коммита — предупреждение', () => {
  const file = process.cwd() + '/inbox/acceptance/2026-12-13-x.md'
  const result = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны до кода, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 2_000 }),
    firstCommitMs: 1_000,
  })
  assert.deepEqual(result.errors, [])
  assert.match(result.warnings.join(' '), /новее первого коммита/)
  const honest = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны до кода, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 500 }),
    firstCommitMs: 1_000,
  })
  assert.deepEqual(honest.warnings, [])
})

test('checkAcceptance: пути нет — предупреждение, но не отказ', () => {
  const result = checkAcceptance({ cardText: card('- приёмка: 2 вопроса, до кода.') })
  assert.deepEqual(result.errors, [])
  assert.match(result.warnings.join(' '), /нет пути к носителю/)
})
