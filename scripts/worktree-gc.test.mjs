/**
 * @file scripts/worktree-gc.test.mjs
 * @role Тесты уборки деревьев: влитая (squash) ветка + дерево убираются,
 *       незапушенная и ветка «ещё на origin» остаются, dry-run ничего не трогает.
 *
 * Фикстура — bare-origin и клон «main» с деревьями `.worktrees/*`. Сети нет:
 * PR-состояние не спрашивается (`--no-network`), squash-мерж виден по upstream.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { prState } from './worktree-gc.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'worktree-gc.mjs')

function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(cwd, file, content, message) {
  writeFileSync(join(cwd, file), content)
  sh(cwd, 'add', '-A')
  sh(cwd, 'commit', '-qm', message)
}

function run(repo, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, '--repo', repo, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '' },
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'wt-gc-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bare = join(root, 'origin.git')
  sh(root, 'init', '-q', '--bare', bare)

  const repo = join(root, 'main')
  sh(root, 'clone', '-q', bare, 'main')
  sh(repo, 'config', 'user.email', 'test@example.com')
  sh(repo, 'config', 'user.name', 'wt-gc test')
  sh(repo, 'checkout', '-q', '-b', 'main')
  commit(repo, 'README.md', '# base\n', 'main: base')
  sh(repo, 'push', '-q', '-u', 'origin', 'main')

  // Влитая squash-мержем ветка: запушена, PR «слит», ветка на origin удалена.
  const merged = join(root, 'wt-merged')
  sh(repo, 'worktree', 'add', '-q', '-b', 'feat/merged', merged, 'origin/main')
  commit(merged, 'feat.txt', 'feature\n', 'feat: merged')
  sh(merged, 'push', '-q', '-u', 'origin', 'feat/merged')
  sh(repo, 'merge', '--squash', '-q', 'feat/merged')
  sh(repo, 'commit', '-qm', 'squash: feat merged')
  sh(repo, 'push', '-q', 'origin', 'main')
  sh(repo, 'push', '--delete', '-q', 'origin', 'feat/merged')

  // Незапушенная ветка — чужая незавершённая работа.
  const local = join(root, 'wt-local')
  sh(repo, 'worktree', 'add', '-q', '-b', 'feat/local', local, 'origin/main')
  commit(local, 'wip.txt', 'wip\n', 'wip')

  // Ветка «ещё на origin» — открытый PR или чужая работа.
  const open = join(root, 'wt-open')
  sh(repo, 'worktree', 'add', '-q', '-b', 'feat/open', open, 'origin/main')
  commit(open, 'open.txt', 'open\n', 'open')
  sh(open, 'push', '-q', '-u', 'origin', 'feat/open')

  return { root, bare, repo, merged, local, open }
}

test('dry-run: видит влитое, ничего не удаляет', (t) => {
  const { repo, root, merged } = setup(t)

  // Ветка, влитая fast-forward: её причина «влита в origin/main» проверяет,
  // что isMerged смотрит в --repo, а не в текущий каталог процесса
  // (регрессия после перехода на lib/claims).
  const ff = join(root, 'wt-ff')
  sh(repo, 'worktree', 'add', '-q', '-b', 'feat/ff', ff, 'origin/main')
  commit(ff, 'ff.txt', 'ff\n', 'feat: ff')
  sh(ff, 'push', '-q', '-u', 'origin', 'feat/ff')
  sh(repo, 'merge', '--ff-only', '-q', 'feat/ff')
  sh(repo, 'push', '-q', 'origin', 'main')
  sh(repo, 'push', '--delete', '-q', 'origin', 'feat/ff')

  const { code, out } = run(repo, ['--no-network', '--no-fetch'])
  assert.equal(code, 0, out)
  assert.match(out, /dry-run — ничего не удаляю/)
  assert.match(out, /✗ .*wt-merged.*feat\/merged/)
  assert.match(out, /✗ .*wt-ff.*`feat\/ff`: влита в origin\/main/)
  assert.match(out, /повторить с --apply/)
  assert.ok(existsSync(merged), 'dry-run не трогает дерево')
  assert.ok(existsSync(ff), 'dry-run не трогает ff-дерево')
  assert.equal(sh(repo, 'rev-parse', '--verify', '-q', 'refs/heads/feat/merged'), sh(repo, 'rev-parse', 'feat/merged'))
})

test('--apply: убирает влитое, оставляет незапушенное и ветку на origin', (t) => {
  const { repo, merged, local, open } = setup(t)
  const { code, out } = run(repo, ['--apply', '--no-network', '--no-fetch'])
  assert.equal(code, 0, out)
  assert.match(out, /удалено: .*wt-merged/)
  assert.ok(!existsSync(merged), 'дерево влитой ветки удалено')
  assert.match(out, /wt-local.*оставлено \(ветка ни разу не пушена/)
  assert.match(out, /wt-open.*оставлено \(ветка ещё на origin/)
  assert.ok(existsSync(local) && existsSync(open), 'чужие деревья не тронуты')
  assert.equal(sh(repo, 'rev-parse', '--verify', '-q', 'refs/heads/feat/local').length > 0, true)

  const file = join(repo, 'docs', 'history', 'worktree-gc-' + new Date().toISOString().slice(0, 7) + '.md')
  assert.ok(existsSync(file), 'след уборки записан')
  assert.match(readFileSync(file, 'utf8'), /wt-merged/)
})

test('--list: только кандидаты, тихо', (t) => {
  const { repo } = setup(t)
  const { code, out } = run(repo, ['--list', '--no-network', '--no-fetch'])
  assert.equal(code, 0, out)
  assert.match(out, /wt-merged\tfeat\/merged/)
  assert.doesNotMatch(out, /wt-local/)
  assert.doesNotMatch(out, /wt-open/)
})

test('грязное дерево влитой ветки не удаляется', (t) => {
  const { repo, merged } = setup(t)
  writeFileSync(join(merged, 'dirty.txt'), 'не закоммичено\n')
  const { code, out } = run(repo, ['--apply', '--no-network', '--no-fetch'])
  assert.equal(code, 0, out)
  assert.match(out, /wt-merged.*оставлено \(есть незакоммиченные файлы/)
  assert.ok(existsSync(merged))
})

// Долг 2026-12-08: скрипт ходил в api.github.com напрямую, игнорируя GITHUB_API_URL.
test('prState: база API берётся из GITHUB_API_URL', async (t) => {
  const seen = []
  const server = createServer((req, res) => {
    seen.push(req.url)
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify([{ number: 42, state: 'closed', merged_at: '2026-12-08T00:00:00Z' }]))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())

  const previous = process.env.GITHUB_API_URL
  // Слеш на конце — ghApi его срезает (проверяем и это).
  process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}/`
  t.after(() => {
    if (previous === undefined) delete process.env.GITHUB_API_URL
    else process.env.GITHUB_API_URL = previous
  })

  const state = await prState({ owner: 'o', repo: 'r' }, 'token', 'feat/merged')
  assert.equal(state.state, 'merged')
  assert.equal(state.number, 42)
  assert.match(seen[0], /^\/repos\/o\/r\/pulls\?/)
})
