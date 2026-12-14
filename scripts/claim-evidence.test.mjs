import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkClaims } from './claim-evidence.mjs'

const files = (map) => (p) => { if (!(p in map)) throw new Error('нет файла'); return map[p] }

test('утверждение без «проверено:» — замечание, с доказательством — чисто', () => {
  const verdict = checkClaims(['a.md', 'b.md', 'c.txt'], { read: files({
    'a.md': 'Сервис вынесено из dsh и работает.',
    'b.md': 'Сервис вынесено.\n\nпроверено: docker ps → Up, 14.12',
    'c.txt': 'вынесено, но это не документ',
  }) })
  assert.equal(verdict.warnings.length, 1)
  assert.match(verdict.warnings[0], /a\.md:1/)
  assert.match(verdict.warnings[0], /проверено:/)
  assert.equal(verdict.checked, 3)
})

test('документ без утверждений и нечитаемый файл не жалуются', () => {
  const verdict = checkClaims(['quiet.md', 'gone.md'], { read: files({ 'quiet.md': 'Просто описание.' }) })
  assert.deepEqual(verdict.warnings, [])
  assert.deepEqual(verdict.errors, [])
})
