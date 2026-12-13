/**
 * @file scripts/portal-claims.test.mjs
 * @role Регресс 2026-12-09: снимок `docs/portal/claims.json` сверяется с версией
 *       **коммита** (HEAD), а не с `origin/main`. Иначе PR, поднимающий версию
 *       проекта без пересборки снимка, проходит проверку зелёным, а `main` после
 *       squash-мержа краснеет на той же проверке `build`.
 *
 * Фикстура — временный git-репозиторий: проект `demo` с `package.json` и
 * готовый снимок. Сети и токена нет.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'portal-claims.mjs')

function sh(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function write(dir, path, content) {
  const full = join(dir, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content)
}

function pkg(version) {
  return JSON.stringify({ name: 'demo', version }, null, 2) + '\n'
}

function claims(base) {
  return JSON.stringify({
    generatedAt: '2026-12-09T00:00:00.000Z',
    base: 'main',
    branch: null,
    versions: [{ project: 'demo', base, next: '1.1.0', near: [] }],
    testIds: {
      max: null, start: 1, count: 6, range: '', near: [],
    },
  }, null, 2) + '\n'
}

function snapshotBase(repo) {
  const data = JSON.parse(readFileSync(join(repo, 'docs', 'portal', 'claims.json'), 'utf8'))
  return data.versions[0].base
}

function run(repo, args = []) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args, '--repo', repo], { encoding: 'utf8' })
  return { code: res.status, out: res.stdout || '', err: res.stderr || '' }
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-claims-'))
  sh(dir, 'init', '-q', '-b', 'main')
  sh(dir, 'config', 'user.email', 'test@example.com')
  sh(dir, 'config', 'user.name', 'portal-claims test')
  write(dir, 'projects/demo/package.json', pkg('1.0.0'))
  write(dir, 'docs/portal/claims.json', claims('1.0.0'))
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-qm', 'main: demo 1.0.0')
  return dir
}

test('на main готовый снимок совпадает', () => {
  const repo = fixture()
  try {
    const { code, out } = run(repo, ['--check'])
    assert.equal(code, 0, out)
    assert.match(out, /совпадает/)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})

test('PR с поднятой версией без пересборки снимка — красный', () => {
  const repo = fixture()
  try {
    sh(repo, 'checkout', '-q', '-b', 'feat/demo-2')
    write(repo, 'projects/demo/package.json', pkg('1.1.0'))
    sh(repo, 'commit', '-qam', 'feat: bump demo to 1.1.0')
    const { code, err } = run(repo, ['--check'])
    assert.equal(code, 1)
    assert.match(err, /пересоберите/)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})

test('пересборка в той же ветке делает базой версию коммита', () => {
  const repo = fixture()
  try {
    sh(repo, 'checkout', '-q', '-b', 'feat/demo-2')
    write(repo, 'projects/demo/package.json', pkg('1.1.0'))
    sh(repo, 'commit', '-qam', 'feat: bump demo to 1.1.0')
    const built = run(repo)
    assert.equal(built.code, 0, built.err)
    assert.equal(snapshotBase(repo), '1.1.0', 'база снимка — версия коммита, а не origin/main')
    const checked = run(repo, ['--check'])
    assert.equal(checked.code, 0, checked.err)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})

test('незакоммиченный бамп версии виден снимку: рабочее дерево важнее HEAD', () => {
  const repo = fixture()
  try {
    sh(repo, 'checkout', '-q', '-b', 'feat/demo-2')
    // Версия поднята в файле, коммита ещё нет — снимок собирают именно так.
    write(repo, 'projects/demo/package.json', pkg('1.1.0'))
    const built = run(repo)
    assert.equal(built.code, 0, built.err)
    assert.equal(snapshotBase(repo), '1.1.0', 'база — версия из рабочего дерева, а не из старого HEAD')
    const checked = run(repo, ['--check'])
    assert.equal(checked.code, 0, checked.err)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})

test('после мержа в main снимок остаётся зелёным', () => {
  const repo = fixture()
  try {
    sh(repo, 'checkout', '-q', '-b', 'feat/demo-2')
    write(repo, 'projects/demo/package.json', pkg('1.1.0'))
    sh(repo, 'commit', '-qam', 'feat: bump demo to 1.1.0')
    run(repo) // пересборка снимка в той же ветке
    sh(repo, 'checkout', '-q', 'main')
    sh(repo, 'merge', '-q', '--ff-only', 'feat/demo-2')
    const { code, err } = run(repo, ['--check'])
    assert.equal(code, 0, err)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})

test('версия в main без пересборки снимка — красный (регресс инцидента)', () => {
  const repo = fixture()
  try {
    write(repo, 'projects/demo/package.json', pkg('1.0.1'))
    sh(repo, 'commit', '-qam', 'fix: bump demo to 1.0.1 without claims rebuild')
    const { code, err } = run(repo, ['--check'])
    assert.equal(code, 1)
    assert.match(err, /пересоберите/)
  } finally { rmSync(repo, { recursive: true, force: true }) }
})
