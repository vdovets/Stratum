/**
 * @file scripts/journal-slot-reuse.test.mjs
 * @role Повторный запуск createSlotRowPr: существующая удалённая ветка слота переиспользуется,
 *       старая карточка переписывается валидным скелетом, push идёт fast-forward, PR создаётся.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSlotRowPr } from './journal-slot-check.mjs'

function g(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

test('createSlotRowPr: старая удалённая ветка слота без PR удаляется, ветка свежая от origin/main', () => {
  const base = mkdtempSync(join(tmpdir(), 'slot-reuse-'))
  const origin = join(base, 'origin.git')
  g(base, 'init', '--bare', '-q', origin)
  const seed = join(base, 'seed')
  g(base, 'clone', '-q', origin, seed)
  g(seed, 'config', 'user.email', 't@example.com')
  g(seed, 'config', 'user.name', 't')
  mkdirSync(join(seed, 'journal'), { recursive: true })
  mkdirSync(join(seed, 'docs', 'sessions'), { recursive: true })
  writeFileSync(join(seed, 'docs', 'sessions', '.keep'), '')
  mkdirSync(join(seed, 'scripts'), { recursive: true })
  for (const name of ['sessions-index', 'maps-sync', 'knowledge-map']) writeFileSync(join(seed, 'scripts', name + '.mjs'), 'process.exit(0)\n')
  writeFileSync(join(seed, 'scripts', 'inventory.mjs'), 'import { mkdirSync, writeFileSync } from "node:fs"; mkdirSync("docs/recon", { recursive: true }); writeFileSync("docs/recon/inventory.json", "{}");\n')
  writeFileSync(join(seed, 'journal', 'editorial-log.md'),
    '| Дата | Время | Выпуск | Темы | Ссылки | Проверки |\n|---|---|---|---|---|---|\n| 2026-12-19 | 00:00 | ночной | тест | - | 0 |\n')
  g(seed, 'add', '-A')
  g(seed, 'commit', '-qm', 'init')
  g(seed, 'push', '-q', 'origin', 'HEAD:main')
  g(seed, 'checkout', '-q', '-B', 'main', 'origin/main')
  g(seed, 'checkout', '-qb', 'docs/journal-slot-2026-12-20-00')
  mkdirSync(join(seed, 'docs', 'sessions'), { recursive: true })
  writeFileSync(join(seed, 'docs', 'sessions', '2026-12-20-journal-slot-00.md'), '# old card\n')
  g(seed, 'add', '-A')
  g(seed, 'commit', '-qm', 'old branch')
  g(seed, 'push', '-q', 'origin', 'docs/journal-slot-2026-12-20-00')

  const root = join(base, 'work')
  g(base, 'clone', '-q', origin, root)
  mkdirSync(join(root, 'scripts'), { recursive: true })
  writeFileSync(join(root, 'scripts', 'gh-pr.mjs'), 'console.log("PR #999")\n')

  const slot = { date: '2026-12-20', time: '00:00' }
  const row = '| 2026-12-20 | 00:00 | пропуск | — | — | тест |'
  const res = createSlotRowPr({ slot, row, reason: 'тест', root })
  assert.equal(res.pr, '#999')
  assert.notEqual(res.skipped, true)
  g(root, 'fetch', 'origin')
  const log = g(root, 'show', 'origin/docs/journal-slot-2026-12-20-00:journal/editorial-log.md')
  assert.match(log, /2026-12-20 \| 00:00 \| пропуск/)
  const snap = g(root, 'show', 'origin/docs/journal-slot-2026-12-20-00:docs/recon/inventory.json')
  assert.equal(snap, '{}')
  const card = g(root, 'show', 'origin/docs/journal-slot-2026-12-20-00:docs/sessions/2026-12-20-journal-slot-00.md')
  assert.match(card, /## План/)
})
