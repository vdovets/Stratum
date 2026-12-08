/**
 * @file scripts/github-audit.test.mjs
 * @role Фикстуры правил GH-10: версия из CHANGELOG, дубли версий/T-ID среди
 *       открытых PR, висящие PR, отсутствующие теги. Сети нет — проверяются
 *       чистые функции, API подменяется данными в тестах.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  duplicateClaims, parseChangelogVersion, releaseTagProblems, stalePullRequests,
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

test('stalePullRequests: > 36 ч без движения', () => {
  const now = Date.parse('2026-12-09T00:00:00Z')
  const problems = stalePullRequests([
    { number: 1, updated_at: '2026-12-07T00:00:00Z' },
    { number: 2, updated_at: '2026-12-08T12:00:00Z' },
    { number: 3 },
  ], now, 36)
  assert.deepEqual(problems, ['#1 (48 ч)'])
})
