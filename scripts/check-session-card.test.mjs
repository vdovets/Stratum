import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkCard, cardFiles } from './check-session-card.mjs'

const SELF = new URL('./check-session-card.mjs', import.meta.url).pathname

const ok = `---
topic: t
branch: docs/x-1
worktree: .worktrees/x-1
date: 2026-12-12
status: в работе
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

test('checkCard: с 2026-12-25 нужны «План» и строка «Портал:»', () => {
  const card = '---\ntopic: t\nbranch: feat/x\nworktree: .worktrees/x\ndate: 2026-12-25\nguards: pending\nstatus: в работе\nstate: active\nlast-touched: 2026-12-25\nдолгов заведено: 0 / в очередь: 0\n---\n# t\n## Цель и контракт\nЦель: t. Контракт: готово.\n## Сделано\n- ok\n## Проверки\n- ok\n## Сомнения\n- нет\n## Публикация\nнет\n## Дифф\n- a\n## Долги\n- нет\nПростыми словами: ok\n'
  const errs = checkCard(card)
  assert.ok(errs.some((e) => /нет раздела «План»/.test(e)), errs.join(' | '))
  const withPlan = card.replace('## Сделано', '## План\n1. шаг — pending\nПортал: продуктовых правок нет\n## Сделано')
  assert.ok(!checkCard(withPlan).some((e) => /«План»|«Портал:»/.test(e)), checkCard(withPlan).join(' | '))
  const old = card.replace('2026-12-25', '2026-12-20')
  assert.ok(!checkCard(old).some((e) => /«План»|«Портал:»/.test(e)), 'старые карточки не краснеют')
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

test('checkCard: «Публикация» с «—» или номером PR — ошибка', () => {
  for (const bad of ['—', '#512', '512']) {
    const errors = checkCard(ok.replace('abcdef0', bad))
    assert.ok(errors.some((e) => /Публикации/.test(e)), 'значение: ' + bad)
  }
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

test('checkCard: бюджет витка обязателен для новых карточек', () => {
  const future = ok.replace('date: 2026-12-12', 'date: 2026-12-20\nstate: active\nlast-touched: 2026-12-20') + '\n## Долги\n\n- нет — проверено: тест, 2026-12-20, проверка'
  const errors = checkCard(future)
  assert.ok(errors.some((e) => /долгов заведено/.test(e)), errors.join(' | '))
  const withBudget = future.replace('Простыми словами: готово.', '- долгов заведено: 2 / 1\nПростыми словами: готово.')
  assert.deepEqual(checkCard(withBudget), [])
  assert.deepEqual(checkCard(ok), [], 'карточка до 14.12 без строки не краснеет')
})

test('checkCard: новый формат требует ## Долги и исход у каждого пункта', () => {
  const dated = ok.replace('date: 2026-12-12', 'date: 2026-12-13\nstate: active\nlast-touched: 2026-12-18')
  const errors = checkCard(dated)
  assert.ok(errors.some((e) => /Долги/.test(e)), errors.join(' | '))
  const withDebts = dated + '\n## Долги\n\n- нет — проверено: тест, 2026-12-18, проверка'
  assert.deepEqual(checkCard(withDebts), [])
  const open = dated + '\n## Долги\n\n1. Долг — остался.\n'
  assert.ok(checkCard(open).some((e) => /без исхода/.test(e)), checkCard(open).join(' | '))
  const badState = ok.replace('date: 2026-12-12', 'date: 2026-12-13\nstate: broken\nlast-touched: 2026-12-18') + '\n## Долги\n\n- нет — проверено: тест, 2026-12-18, проверка'
  assert.ok(checkCard(badState).some((e) => /state вне списка/.test(e)))
  const futureBare = ok.replace('date: 2026-12-12', 'date: 2026-12-19')
  assert.ok(checkCard(futureBare).some((e) => /нет поля state/.test(e)))
})

test('checkCard: legacy с архивом проходит длинный текст, без архива — отказ', () => {
  const long = 'x\n'.repeat(200)
  const withArchive = ok.replace('guards: pending', 'guards: pending\nlegacy: true') + '\n## Архив (до скелета)\n' + long
  assert.deepEqual(checkCard(withArchive), [])
  const without = ok.replace('guards: pending', 'guards: pending\nlegacy: true') + '\n' + long
  assert.ok(checkCard(without).some((e) => /Архив/.test(e)))
})

/** Временный «checkout»: копия скрипта и каталог карточек с заданными файлами. */
function fakeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'cards-'))
  mkdirSync(join(dir, 'scripts', 'lib'), { recursive: true })
  copyFileSync(SELF, join(dir, 'scripts', 'check-session-card.mjs'))
  copyFileSync(new URL('./lib/session-debts.mjs', import.meta.url), join(dir, 'scripts', 'lib', 'session-debts.mjs'))
  if (files) {
    mkdirSync(join(dir, 'docs', 'sessions'), { recursive: true })
    for (const name of files) writeFileSync(join(dir, 'docs', 'sessions', name), '')
  }
  return dir
}

test('cardFiles: карточка *-session-active.md не выпадает как active.md', () => {
  assert.deepEqual(cardFiles(fakeRepo(['_template.md', 'active.md', 'x-session-active.md', '2026-12-12-ok.md', 'notes.txt'])), [
    '2026-12-12-ok.md',
    'x-session-active.md',
  ])
})

test('cardFiles: каталога нет — null, только шаблон и active.md — пусто', () => {
  assert.equal(cardFiles(fakeRepo(null)), null)
  assert.deepEqual(cardFiles(fakeRepo(['_template.md', 'active.md'])), [])
})

test('CLI --all: нечего проверять — код 0, без падения на grep', () => {
  const dir = fakeRepo(['_template.md', 'active.md'])
  try {
    const out = execFileSync(process.execPath, [join(dir, 'scripts', 'check-session-card.mjs'), '--all'], { encoding: 'utf8' })
    assert.match(out, /нечего проверять/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --all: сломанный checkout (нет docs/sessions) — явная ошибка', () => {
  const dir = fakeRepo(null)
  try {
    assert.throws(() => execFileSync(process.execPath, [join(dir, 'scripts', 'check-session-card.mjs'), '--all'], { stdio: 'pipe' }), /Command failed/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
