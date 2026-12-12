import test from 'node:test'
import assert from 'node:assert/strict'
import { checkCard } from './check-session-card.mjs'

const ok = `---
topic: t
branch: docs/x-1
worktree: .worktrees/x-1
date: 2026-12-12
guards: pending
---
# Сессия

## Цель и контракт

Цель: сделать. Контракт: готово, когда тест зелёный.

## Проверки

- ok

## Сомнения

- нет

## Публикация

abcdef0

## Дифф

- a.md

- приёмка: 3 вопроса, написаны до кода.

Простыми словами: готово.
`

test('checkCard: полная карточка проходит', () => {
  assert.deepEqual(checkCard(ok), [])
})

test('checkCard: нет шапки, поля и разделов — ошибки', () => {
  assert.match(checkCard('# без шапки')[0], /нет шапки/)
  const broken = ok.replace('branch: docs/x-1\n', '').replace('## Проверки', '## Итог')
  const errors = checkCard(broken)
  assert.ok(errors.length >= 2, errors.join(" | "))
})

test('checkCard: потеря worktree — ошибка, как и потеря branch', () => {
  const without = ok.replace('worktree: .worktrees/x-1\n', '')
  assert.ok(checkCard(without).some((e) => /нет поля worktree/.test(e)), checkCard(without).join(' | '))
  // «не зафиксировано» — законное значение: старые карточки его и пишут
  assert.deepEqual(checkCard(ok.replace('.worktrees/x-1', 'не зафиксировано')), [])
})

test('checkCard: без «Сомнений», «Публикации» или при >40 строках — ошибка', () => {
  const missing = ok.replace('## Сомнения', '## Итоги').replace('## Публикация', '## Итог')
  assert.ok(checkCard(missing).some((e) => /Сомнения|Публикация/.test(e)))
  const long = ok + '\n' + 'x'.repeat(10) + '\n'.repeat(50)
  assert.ok(checkCard(long).some((e) => /40 строк/.test(e)))
})

test('checkCard: «Публикация» с pending — ошибка', () => {
  const bad = ok.replace('abcdef0', 'pending')
  assert.ok(checkCard(bad).some((e) => /Публикации/.test(e)))
})

test('checkCard: без строки «Простыми словами» — ошибка', () => {
  const without = ok.replace('Простыми словами: готово.\n', '')
  assert.ok(checkCard(without).some((e) => /Простыми словами/.test(e)))
})

test('checkCard: без строки приёмки — ошибка', () => {
  const without = ok.replace('- приёмка: 3 вопроса, написаны до кода.\n', '')
  const errors = checkCard(without)
  assert.ok(errors.some((e) => e.includes('приёмка')))
})

test('checkCard: legacy с архивом проходит длинный текст, без архива — отказ', () => {
  const long = 'x\n'.repeat(200)
  const withArchive = ok.replace('guards: pending', 'guards: pending\nlegacy: true') + '\n## Архив (до скелета)\n' + long
  assert.deepEqual(checkCard(withArchive), [])
  const without = ok.replace('guards: pending', 'guards: pending\nlegacy: true') + '\n' + long
  assert.ok(checkCard(without).some((e) => /Архив/.test(e)))
})
