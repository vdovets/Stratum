/**
 * @file scripts/github-audit.test.mjs
 * @role Фикстуры правил GH-10: версия из CHANGELOG, дубли версий/T-ID среди
 *       открытых PR, висящие PR, отсутствующие теги. Сети нет — проверяются
 *       чистые функции, API подменяется данными в тестах.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  checksVerdict, duplicateClaims, movementProblems, parseChangelogVersion, releaseTagProblems,
} from './github-audit.mjs'

test('parseChangelogVersion: [x.y.z], без скобок и prerelease', () => {
  assert.equal(parseChangelogVersion('# Changelog\n\n## [1.17.0] — 2026-12-08\n'), '1.17.0')
  assert.equal(parseChangelogVersion('# Changelog\n\n## 1.16.1 — 2026-12-08\n'), '1.16.1')
  assert.equal(parseChangelogVersion('# Changelog\n\n## [1.18.0-rc.1] — 2026-12-09\n'), '1.18.0-rc.1')
  assert.equal(parseChangelogVersion('# Changelog\n\nтекст без версии\n'), null)
  assert.equal(parseChangelogVersion(''), null)
})

test('releaseTagProblems: тег из package.json и CHANGELOG, без повторов', () => {
  const one = releaseTagProblems({
    packageVersion: '1.18.0', changelogVersion: '1.17.0', tags: ['tgbridge-v1.17.0'],
  })
  assert.deepEqual(one, [{ version: '1.18.0', source: 'package.json', tag: 'tgbridge-v1.18.0' }])

  const same = releaseTagProblems({
    packageVersion: '1.17.0', changelogVersion: '1.17.0', tags: [],
  })
  assert.equal(same.length, 1, 'одна версия — одна находка, не две')

  assert.deepEqual(releaseTagProblems({
    packageVersion: '1.17.0', changelogVersion: '1.17.0', tags: ['tgbridge-v1.17.0'],
  }), [])
})

test('duplicateClaims: версия и новый T-ID у двух PR', () => {
  const problems = duplicateClaims({
    mainVersion: '1.17.0',
    mainIds: ['T-200'],
    pulls: [
      { number: 1, version: '1.18.0', ids: ['T-200', 'T-201'] },
      { number: 2, version: '1.18.0', ids: ['T-201'] },
    ],
  })
  assert.deepEqual(problems, ['версия 1.18.0 у #1, #2', 'T-201 у #1, #2'])
})

test('duplicateClaims: версия из main и T-ID одного PR не считаются дублем', () => {
  const problems = duplicateClaims({
    mainVersion: '1.17.0',
    mainIds: ['T-200'],
    pulls: [
      { number: 1, version: '1.17.0', ids: ['T-200'] },
      { number: 2, version: '1.18.0', ids: ['T-202'] },
    ],
  })
  assert.deepEqual(problems, [])
})

test('movementProblems: behind > 1 ч и без движения > 24 ч', () => {
  const now = Date.parse('2026-12-09T12:00:00Z')
  const problems = movementProblems([
    { number: 1, auto_merge: {}, mergeable_state: 'behind', updated_at: '2026-12-09T09:00:00Z' },
    { number: 2, auto_merge: {}, mergeable_state: 'clean', updated_at: '2026-12-09T11:00:00Z' },
    { number: 3, updated_at: '2026-12-08T00:00:00Z' },
    { number: 4, updated_at: '2026-12-09T11:00:00Z' },
  ], now)
  assert.deepEqual(problems, ['#1 behind 3 ч', '#3 без движения 1 дн'])
})

test('checksVerdict: идут в пределах grace — не ошибка, висят — ошибка', () => {
  const runs = [
    { name: 'verify', status: 'completed', conclusion: 'success' },
    { name: 'build', status: 'in_progress', conclusion: null },
  ]
  assert.equal(checksVerdict(runs, [], 2).ok, true)
  assert.equal(checksVerdict(runs, [], 30).ok, false)
  assert.equal(checksVerdict([], [], 0).ok, false)
  assert.equal(checksVerdict([
    { name: 'verify', status: 'completed', conclusion: 'failure' },
  ], [], 0).ok, false)
})
