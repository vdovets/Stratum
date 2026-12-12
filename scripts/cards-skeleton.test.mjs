/**
 * @file scripts/cards-skeleton.test.mjs
 * @role Перенос карточки в скелет: «Публикация» не берёт номер PR, повторный --write
 *       не наращивает «Архив», sha остаётся sha.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrateCard, publication } from './cards-skeleton.mjs'
import { checkCard } from './check-session-card.mjs'

const SCRIPT = new URL('./cards-skeleton.mjs', import.meta.url).pathname

/** Старая карточка до скелета: номер PR в шапке, «Публикация» без sha. */
const oldCard = `---
topic: Старая тема
branch: fix/old-1
worktree: .worktrees/old-1
pr: "#512"
status: влито
date: 2026-12-01
guards: не прогонялись
---
# Сессия 2026-12-01 — старая тема

## Что сделано

- что-то сделано.

## Публикация

нет
`

const archiveCount = (text) => (text.match(/^##\s+Архив \(до скелета\)/gm) || []).length

test('publication: номер PR не становится публикацией', () => {
  assert.equal(publication({ pr: '#512' }, ''), 'нет')
  assert.equal(publication({ pr: '512' }, ''), 'нет')
})

test('publication: sha из старого раздела «Публикация» сохраняется', () => {
  const body = '## Публикация\n\n8df41ab\n\n## Дифф\n\n- файлы\n'
  assert.equal(publication({ pr: '—' }, body), '8df41ab')
})

test('migrateCard: карточка с pr: «#512» проходит проверку формы', () => {
  const migrated = migrateCard(oldCard, '2026-12-01-old.md')
  assert.deepEqual(checkCard(migrated.text, '2026-12-01-old.md'), [])
  assert.match(migrated.text, /^## Публикация\n\nнет$/m)
})

test('migrateCard: повторный перенос не наращивает «Архив»', () => {
  const once = migrateCard(oldCard, '2026-12-01-old.md').text
  const twice = migrateCard(once, '2026-12-01-old.md').text
  assert.equal(archiveCount(once), 1)
  assert.equal(archiveCount(twice), 1)
  assert.equal(twice, once, 'карточка по скелету должна оставаться той же самой')
})

test('CLI: второй --write не меняет файл (идемпотентность)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cards-skeleton-'))
  try {
    const file = join(dir, '2026-12-01-old.md')
    writeFileSync(file, oldCard)
    execFileSync(process.execPath, [SCRIPT, '--write', '--quiet', '--dir', dir], { stdio: 'pipe' })
    const first = readFileSync(file, 'utf8')
    execFileSync(process.execPath, [SCRIPT, '--write', '--quiet', '--dir', dir], { stdio: 'pipe' })
    const second = readFileSync(file, 'utf8')
    assert.equal(archiveCount(first), 1)
    assert.equal(second, first)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
