/**
 * @file scripts/rules-check.test.mjs
 * @role Фикстуры реестра правил: покрытие GH-01…GH-10, документы, проверки, дубли.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checkRegistry } from './rules-check.mjs'

const ghRules = Array.from({ length: 11 }, (_, i) => ({
  id: 'R-' + String(i + 1).padStart(2, '0'),
  rule: 'правило ' + (i + 1),
  doc: 'docs/github-rules.md',
  check: 'GH-' + String(i + 1).padStart(2, '0'),
  kind: 'gh',
}))

const doc = ['| ID | Что |', '|---|---|',
  ...Array.from({ length: 11 }, (_, i) => `| GH-${String(i + 1).padStart(2, '0')} | x |`)].join('\n')

const ok = (extra = []) => ({ rules: [...ghRules, ...extra] })

test('checkRegistry: полный реестр GH + script + manual — без ошибок', () => {
  const result = checkRegistry(ok([
    { id: 'R-12', rule: 'версия выше main', doc: 'docs/branch-guard.md', check: 'scripts/check-branch.mjs', kind: 'script' },
    { id: 'R-13', rule: 'треды не теряются', doc: 'docs/parallel-sessions.md', check: null, kind: 'manual' },
  ]), { fileExists: () => true, githubDoc: doc })
  assert.deepEqual(result.errors, [])
  assert.equal(result.counts.total, 13)
  assert.deepEqual(result.manual, ['R-13'])
})

test('checkRegistry: нет правила для GH-11 и строки в доке', () => {
  const data = { rules: ghRules.slice(0, 10) }
  const result = checkRegistry(data, { fileExists: () => true, githubDoc: doc })
  assert.ok(result.errors.some((e) => e.includes('GH-11')))
})

test('checkRegistry: нет документа или проверки', () => {
  const result = checkRegistry(ok([
    { id: 'R-11', rule: 'версия выше main', doc: 'docs/missing.md', check: 'scripts/nope.mjs', kind: 'script' },
  ]), { fileExists: (path) => !/missing|nope/.test(path), githubDoc: doc })
  assert.ok(result.errors.some((e) => e.includes('docs/missing.md')))
  assert.ok(result.errors.some((e) => e.includes('scripts/nope.mjs')))
})

test('checkRegistry: дубль id и неизвестный kind', () => {
  const result = checkRegistry(ok([
    { id: 'R-01', rule: 'дубль', doc: 'docs/github-rules.md', check: 'GH-01', kind: 'gh' },
    { id: 'R-99', rule: 'что-то', doc: 'docs/github-rules.md', check: 'GH-01', kind: 'weird' },
  ]), { fileExists: () => true, githubDoc: doc })
  assert.ok(result.errors.some((e) => e.includes('дубль id R-01')))
  assert.ok(result.errors.some((e) => e.includes('weird')))
})
