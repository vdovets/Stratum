/**
 * @file scripts/acceptance.test.mjs
 * @role Приёмка до публикации: носитель есть, он не в /tmp, «до кода» не врёт.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptancePath, checkAcceptance, claimsBefore, dropLateAcceptance } from './lib/acceptance.mjs'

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

test('checkAcceptance: носитель новее первого коммита — ошибка по времени файла, а не по словарю', () => {
  const file = process.cwd() + '/inbox/acceptance/2026-12-13-x.md'
  const result = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны до кода, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 2_000 }),
    firstCommitMs: 1_000,
  })
  assert.match(result.errors.join(' '), /новее первого коммита/)
  const evasive = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны после первого черновика, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 2_000 }),
    firstCommitMs: 1_000,
  })
  assert.match(evasive.errors.join(' '), /новее первого коммита/)
  const measured = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, до/после — `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 2_000 }),
    firstCommitMs: 1_000,
  })
  assert.match(measured.errors.join(' '), /новее первого коммита/)
  const explicit = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны после кода, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 2_000 }),
    firstCommitMs: 1_000,
  })
  assert.match(explicit.errors.join(' '), /новее первого коммита/)
  const honest = checkAcceptance({
    cardText: card('- приёмка: 3 вопроса, написаны до кода, `inbox/acceptance/2026-12-13-x.md`'),
    stat: stat({ [file]: 500 }),
    firstCommitMs: 1_000,
  })
  assert.deepEqual(honest.errors, [])
  assert.deepEqual(honest.warnings, [])
})

test('checkAcceptance: пути нет — предупреждение, но не отказ', () => {
  const result = checkAcceptance({ cardText: card('- приёмка: 2 вопроса, до кода.') })
  assert.deepEqual(result.errors, [])
  assert.match(result.warnings.join(' '), /нет пути к носителю/)
})

test('приёмка после кода — ошибка, не предупреждение', () => {
  const card = 'приёмка: 2 вопроса, написаны после кода — inbox/acceptance/x.md'
  const res = checkAcceptance({ cardText: card, stat: () => 1, root: '/tmp' })
  assert.ok(res.errors.some((e) => e.includes('после кода')), 'должна быть ошибка')
  assert.equal(res.warnings.some((w) => w.includes('после кода')), false, 'предупреждения больше нет')
})

test('dropLateAcceptance снимает только свою ошибку и только с причиной', () => {
  const errors = ['приёмка написана после кода — ...', 'носитель приёмки не найден: x.md']
  assert.deepEqual(dropLateAcceptance(errors, '').errors, errors, 'без причины не снимаем')
  const res = dropLateAcceptance(errors, 'причина из чата')
  assert.deepEqual(res.errors, ['носитель приёмки не найден: x.md'])
  assert.equal(res.bypassed, true)
  assert.equal(dropLateAcceptance(['другая ошибка'], 'причина').bypassed, false)
})

test('«после» судится по строке приёмки, а не по всему тексту', () => {
  const honest = card('- приёмка: 3 вопроса, до/после — inbox/acceptance/x.md\n## Открыто\nпосле мержа — уборка.')
  const res = checkAcceptance({ cardText: honest, stat: () => 1, root: '/tmp' })
  assert.equal(res.errors.some((e) => e.includes('после кода')), false, 'честная «до/после» не блокируется')

  const late = card('- приёмка: 3 вопроса, написаны после кода — inbox/acceptance/x.md')
  assert.ok(checkAcceptance({ cardText: late, stat: () => 1, root: '/tmp' }).errors.some((e) => e.includes('после кода')))

  const noPath = card('- приёмка: 3 вопроса, написаны после кода.')
  assert.ok(checkAcceptance({ cardText: noPath, stat: () => 1, root: '/tmp' }).errors.some((e) => e.includes('после кода')), 'и без пути к носителю')
})
