import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reviewFileName, judgmentFilled, diffFromBase } from './session-ai-review.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'session-ai-review.mjs')

function run(root, extra = {}, env = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...extra], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      SESSION_AI_REVIEW_ROOT: root,
      SESSION_AI_REVIEW_TODAY: '2026-12-17',
      SESSION_AI_REVIEW_FILE: '',
      DSH_SESSION_ID: 'session-1111-aaaa-bbbb',
      ...env,
    },
  })
}

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), 'session-ai-review-'))
  mkdirSync(join(root, 'docs', 'history'), { recursive: true })
  mkdirSync(join(root, 'scripts'), { recursive: true })
  return root
}

test('имя отчёта уникально по сессии и сохраняет прежнее имя без id', () => {
  assert.equal(reviewFileName('2026-12-17', 'session-1111-aaaa'), '2026-12-17-session-ai-review-session1111a.md')
  assert.equal(reviewFileName('2026-12-17', ''), '2026-12-17-session-ai-review.md')
})

test('две сессии пишут разные файлы; повтор не перезаписывает без --force', () => {
  const root = tempRoot()
  const a = run(root, ['--write'], { DSH_SESSION_ID: 'session-aaaa-1111' })
  assert.equal(a.status, 0, a.stderr)
  const fileA = join(root, 'docs', 'history', reviewFileName('2026-12-17', 'session-aaaa-1111'))
  assert.equal(existsSync(fileA), true)
  const b = run(root, ['--write'], { DSH_SESSION_ID: 'session-bbbb-2222' })
  assert.equal(b.status, 0, b.stderr)
  const fileB = join(root, 'docs', 'history', reviewFileName('2026-12-17', 'session-bbbb-2222'))
  assert.equal(existsSync(fileB), true)
  assert.notEqual(fileA, fileB)
  const before = readFileSync(fileA, 'utf8')
  const again = run(root, ['--write'], { DSH_SESSION_ID: 'session-aaaa-1111' })
  assert.match(again.stdout, /отчёт уже есть/)
  assert.equal(readFileSync(fileA, 'utf8'), before)
  const forced = run(root, ['--write', '--force'], { DSH_SESSION_ID: 'session-aaaa-1111' })
  assert.equal(forced.status, 0)
  assert.match(readFileSync(fileA, 'utf8'), /Без ИИ в каждом шаге/)
})

test('--check: пустое суждение — ошибка, заполненное — ок', () => {
  const root = tempRoot()
  const res = run(root, ['--write'])
  assert.equal(res.status, 0, res.stderr)
  const file = join(root, 'docs', 'history', reviewFileName('2026-12-17', 'session-1111-aaaa-bbbb'))
  assert.equal(run(root, ['--check']).status, 1)
  assert.equal(judgmentFilled(readFileSync(file, 'utf8')), false)
  assert.equal(judgmentFilled('## Суждение\n1. a: один\n2. b:\n3. c:\n4. d:\n5. e:\n'), false)
  const filled = readFileSync(file, 'utf8')
    .replace('1. Что сделано скриптами/математикой (0 ИИ):', '1. Что сделано скриптами/математикой (0 ИИ): git status и token-report.')
    .replace('2. Где ИИ был нужен именно для суждения/кода/исследования:', '2. Где ИИ был нужен именно для суждения/кода/исследования: выбор формулировок.')
    .replace('3. Где можно было не включать ИИ и перевести в скрипт (и что внедрено/предложено):', '3. Где можно было не включать ИИ и перевести в скрипт (и что внедрено/предложено): отчёт — скриптом.')
  writeFileSync(file, filled)
  assert.equal(judgmentFilled(filled), true)
  assert.equal(run(root, ['--check']).status, 0)
})

test('diffFromBase: коммиты ветки + рабочее дерево + untracked, без дублей', () => {
  const git = (args) => {
    if (args[0] === 'diff' && args[2] === 'origin/main...HEAD') return 'docs/a.md\nscripts/x.mjs\n'
    if (args[0] === 'diff' && args[2] === 'HEAD') return 'docs/b.md\nscripts/x.mjs\n'
    if (args.includes('--others')) return 'docs/new.md\n'
    return ''
  }
  const diff = diffFromBase({ root: '/repo', base: 'origin/main', git })
  assert.deepEqual(diff.committed, ['docs/a.md', 'scripts/x.mjs'])
  assert.deepEqual(diff.working, ['docs/b.md', 'scripts/x.mjs'])
  assert.deepEqual(diff.untracked, ['docs/new.md'])
  assert.deepEqual(diff.all, ['docs/a.md', 'docs/b.md', 'docs/new.md', 'scripts/x.mjs'])
})

test('--stdout печатает каркас без записи', () => {
  const root = tempRoot()
  const res = run(root, ['--stdout'])
  assert.equal(res.status, 0, res.stderr)
  assert.match(res.stdout, /Итог сессии: ИИ и математика/)
  assert.match(res.stdout, /Без ИИ: /)
  assert.equal(existsSync(join(root, 'docs', 'history', reviewFileName('2026-12-17', 'session-1111-aaaa-bbbb'))), false)
})

test('R-27 закреплено в AGENTS/доках/реестре и напоминании no-ai-window', () => {
  for (const f of ['AGENTS.md', 'docs/agents-global.md', 'docs/plan-and-goal.md', 'docs/no-ai-first.md']) {
    assert.match(readFileSync(join(ROOT, f), 'utf8'), /Без ИИ/, f)
  }
  const reg = JSON.parse(readFileSync(join(ROOT, 'docs/rules/registry.json'), 'utf8'))
  assert.ok(reg.rules.find((x) => x.id === 'R-27'), 'нет R-27')
  const w = readFileSync(join(ROOT, 'infra/dsh-no-ai-window/index.js'), 'utf8')
  assert.match(w, /Без ИИ \(шаг\)/)
})
