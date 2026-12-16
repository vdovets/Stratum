import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { findCard, startChecklist } from './session-ritual.mjs'

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'session-ritual.mjs')

test('session-ritual: находит карточку по ветке', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'session-ritual-'))
  mkdirSync(path.join(root, 'docs', 'sessions'), { recursive: true })
  writeFileSync(path.join(root, 'docs', 'sessions', '2026-12-16-x.md'), '---\nbranch: fix/x-1\n---\n')
  assert.equal(findCard(root, 'fix/x-1'), path.join('docs', 'sessions', '2026-12-16-x.md'))
  assert.equal(findCard(root, 'fix/y-1'), null)
})

test('session-ritual: чек-лист содержит цель, план, карточку, ledger, стражей и закрытие', () => {
  const text = startChecklist()
  for (const word of ['Цель', 'План', 'Карточка', 'ledger', 'Стражи', 'Закрытие']) assert.match(text, new RegExp(word))
  const r = spawnSync(process.execPath, [script, '--start'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /Ритуал сессии/)
})
