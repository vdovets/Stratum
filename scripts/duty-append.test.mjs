/**
 * @file scripts/duty-append.test.mjs
 * @role Append-only ledger: новая строка, бэкап до записи, отказ на дубль и повторное закрытие.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendDebt } from './duty-append.mjs'

function fixture(text) {
  const dir = mkdtempSync(join(tmpdir(), 'duty-append-'))
  const ledger = join(dir, 'ledger.md')
  writeFileSync(ledger, text)
  return { dir, ledger }
}

test('appendDebt: дописывает строку и делает бэкап прежнего содержимого', () => {
  const { dir, ledger } = fixture('- [ ] P2. 2026-12-20: старый долг\n')
  const line = '- [x] P2. 2026-12-24: старый долг — ЗАКРЫТО (строка 1): причина'
  const res = appendDebt({ ledger, line, now: new Date('2026-12-24T20:00:00Z') })
  assert.equal(res.backup, join(dir, 'ledger.bak-20261224T200000Z'))
  assert.equal(readFileSync(res.backup, 'utf8'), '- [ ] P2. 2026-12-20: старый долг\n')
  assert.match(readFileSync(ledger, 'utf8'), /старый долг — ЗАКРЫТО \(строка 1\)/)
  assert.equal(readdirSync(dir).filter((f) => f.startsWith('ledger.bak-')).length, 1)
})

test('appendDebt: дубль строки и повторное закрытие отклоняются без записи', () => {
  const { ledger } = fixture(
    '- [ ] P2. 2026-12-20: долг\n- [x] P2. 2026-12-24: долг — ЗАКРЫТО (строка 1): причина\n',
  )
  const before = readFileSync(ledger, 'utf8')
  assert.throws(() => appendDebt({ ledger, line: '- [ ] P2. 2026-12-20: долг' }), /дублирующая/)
  assert.throws(
    () => appendDebt({ ledger, line: '- [x] P2. 2026-12-24: долг — ЗАКРЫТО (строка 1): ещё раз' }),
    /уже закрыта/,
  )
  assert.equal(readFileSync(ledger, 'utf8'), before)
})

test('appendDebt: пустая/многострочная/неформатная строка отклоняется', () => {
  const { ledger } = fixture('- [ ] P2. 2026-12-20: долг\n')
  assert.throws(() => appendDebt({ ledger, line: '' }), /начинаться/)
  assert.throws(() => appendDebt({ ledger, line: 'просто текст' }), /начинаться/)
  assert.throws(() => appendDebt({ ledger, line: '- [ ] P2. 2026-12-24: две\nстроки' }), /одна запись/)
})
