/**
 * @file scripts/sessions-archive-merged.test.mjs
 * @role Тесты архивации влитых карточек: разбор веток, правка только шапки,
 *       отказ без данных, dry-run и --apply через --map.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { archiveText, branchesOf, planArchive } from './sessions-archive-merged.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'sessions-archive-merged.mjs')

function card({
  topic = 'Тема', branch = 'feat/a', status = 'в работе', date = '2026-12-18',
  state = '', lastTouched = '',
} = {}) {
  const extra = [
    state ? `state: ${state}` : '',
    lastTouched ? `last-touched: ${lastTouched}` : '',
  ].filter(Boolean).join('\n')
  return `---\ntopic: ${topic}\nbranch: ${branch}\nworktree: .worktrees/a\npr: —\nstatus: ${status}\ndate: ${date}\n${extra}${extra ? '\n' : ''}---\n# ${topic}\nтело не трогаем\n`
}

test('branchesOf: ветки из branch/branches без аннотаций PR', () => {
  assert.deepEqual(branchesOf({ branch: 'docs/a → fix/b + feat/c' }), ['docs/a', 'fix/b', 'feat/c'])
  assert.deepEqual(branchesOf({ branch: 'feat/laptop-bridge-clean (#692) — влиты: #700' }), ['feat/laptop-bridge-clean'])
  assert.deepEqual(branchesOf({ branch: 'docs/a', branches: '[fix/b, feat/c]' }), ['docs/a', 'fix/b', 'feat/c'])
  assert.deepEqual(branchesOf({ branch: 'не зафиксирована' }), [])
})

test('archiveText: status → влито, state/last-touched обновляются, тело цело', () => {
  const text = card({ state: 'active', lastTouched: '2026-12-17' })
  const next = archiveText(text, { today: '2026-12-18' })
  assert.match(next, /^status: влито$/m)
  assert.match(next, /^state: archived$/m)
  assert.match(next, /^last-touched: 2026-12-18$/m)
  assert.match(next, /тело не трогаем/)
  const legacy = archiveText(card(), { today: '2026-12-18' })
  assert.match(legacy, /^status: влито$/m)
  assert.doesNotMatch(legacy, /^state:/m, 'старым карточкам state не добавляем')
  assert.doesNotMatch(legacy, /^last-touched:/m)
  const noStatus = '---\ntopic: Без статуса\nbranch: feat/a\ndate: 2026-12-18\n---\n# x\n'
  assert.match(archiveText(noStatus, { today: '2026-12-18' }), /^status: влито$/m, 'нет строки status — добавляем')
})

test('planArchive: все ветки влиты, завершённые статусы не трогает', () => {
  const merged = new Set(['feat/a', 'fix/b'])
  const noStatus = '---\ntopic: Без статуса\nbranch: feat/a\ndate: 2026-12-18\n---\n# x\n'
  const cards = [
    { name: 'a.md', text: card({ branch: 'feat/a', status: 'в работе' }) },
    { name: 'b.md', text: card({ branch: 'fix/b', status: 'ждёт ревью' }) },
    { name: 'c.md', text: card({ branch: 'feat/c', status: 'в работе' }) },
    { name: 'd.md', text: card({ branch: 'feat/a', status: 'архив' }) },
    { name: 'e.md', text: card({ branch: 'feat/a', status: 'влито' }) },
    { name: 'f.md', text: card({ branch: 'не зафиксирована', status: 'в работе' }) },
    { name: 'g.md', text: card({ branch: 'feat/a', status: 'ждёт мержа' }) },
    { name: 'h.md', text: noStatus },
    { name: 'i.md', text: '---\ntopic: Длинная\nbranch: feat/a\ndate: 2026-12-18\n---\n' + Array(38).fill('строка').join('\n') + '\n' },
  ]
  const { updates, skipped } = planArchive(cards, merged, { today: '2026-12-18' })
  assert.deepEqual(updates.map((item) => item.name), ['a.md', 'b.md', 'g.md', 'h.md'])
  assert.deepEqual(skipped.map((item) => item.name), ['c.md', 'f.md', 'i.md'])
  assert.equal(updates[0].text.includes('status: влито'), true)
  assert.equal(updates[3].text.includes('status: влито'), true)
})

function fixture(t) {
  const repo = mkdtempSync(join(tmpdir(), 'sessions-archive-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const dir = join(repo, 'docs', 'sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'a.md'), card({ topic: 'A', branch: 'feat/a' }))
  writeFileSync(join(dir, 'b.md'), card({ topic: 'B', branch: 'feat/b' }))
  const map = join(repo, 'map.json')
  writeFileSync(map, JSON.stringify({ merged: ['feat/a'] }))
  return { repo, dir, map }
}

function run(repo, args) {
  const result = spawnSync(process.execPath, [SCRIPT, '--root', repo, ...args], {
    encoding: 'utf8', cwd: repo,
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

test('CLI: dry-run не пишет, --apply закрывает только влитые', (t) => {
  const { repo, dir, map } = fixture(t)
  const dry = run(repo, ['--map', map])
  assert.equal(dry.code, 0, dry.err)
  assert.match(dry.out, /будет закрыта: a\.md/)
  assert.match(dry.out, /к архивации \(dry-run\): 1 из 2/)
  assert.match(readFileSync(join(dir, 'a.md'), 'utf8'), /^status: в работе$/m)

  const applied = run(repo, ['--map', map, '--apply'])
  assert.equal(applied.code, 0, applied.err)
  assert.match(applied.out, /закрыто: 1 из 2/)
  assert.match(readFileSync(join(dir, 'a.md'), 'utf8'), /^status: влито$/m)
  assert.match(readFileSync(join(dir, 'b.md'), 'utf8'), /^status: в работе$/m)
})

test('CLI: без карты и без данных — честный отказ, файлы не тронуты', (t) => {
  const { repo, dir } = fixture(t)
  const result = run(repo, [])
  assert.equal(result.code, 2)
  assert.match(result.err, /не проверить/)
  assert.match(readFileSync(join(dir, 'a.md'), 'utf8'), /^status: в работе$/m)
})

test('CLI --json: машиночитаемый список к архивации', (t) => {
  const { repo, map } = fixture(t)
  const result = run(repo, ['--map', map, '--json'])
  assert.equal(result.code, 0, result.err)
  const data = JSON.parse(result.out)
  assert.equal(data.ok, true)
  assert.equal(data.applied, false)
  assert.deepEqual(data.updates.map((item) => item.name), ['a.md'])
  assert.deepEqual(data.skipped.map((item) => item.name), ['b.md'])
})
