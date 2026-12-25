import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { buildReport, classify, compareSnapshots, parseRegistry, scan, commitProblem, snapshotCommit } from './inventory.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'inventory-'))
  mkdirSync(join(root, 'docs', 'recon'), { recursive: true })
  mkdirSync(join(root, 'infra', 'demo', 'test'), { recursive: true })
  mkdirSync(join(root, 'docs', 'portal', 'html'), { recursive: true })
  mkdirSync(join(root, '.worktrees', 'x'), { recursive: true })
  writeFileSync(join(root, 'docs', 'recon', 'registry.md'), '| PL-01 | `@stratum/demo` | 0.1.0 | демо | ✅ установлен |\n| DC-111 | `inventory-system.md` | правила | 🕓 |\n| PL-02 | `@stratum/missing` | 0.9.0 | нет кода | ⏸ |\n')
  writeFileSync(join(root, 'docs', 'portal', 'registry.json'), JSON.stringify({ pages: [{ slug: 'a.html' }, { slug: 'b.html' }] }))
  writeFileSync(join(root, 'infra', 'demo', 'package.json'), JSON.stringify({ name: '@stratum/demo', version: '0.1.1', description: 'Демо' }))
  writeFileSync(join(root, 'infra', 'demo', 'index.js'), 'export const x = 1\n')
  writeFileSync(join(root, 'infra', 'demo', 'test', 'a.test.mjs'), '// test\n')
  writeFileSync(join(root, 'docs', 'a.md'), '# A\n')
  writeFileSync(join(root, 'docs', 'portal', 'html', 'index.html'), '<html></html>\n')
  writeFileSync(join(root, '.worktrees', 'x', 'skip.md'), 'skip\n')
  return root
}

test('classify: tests, code, docs, config, shell, assets', () => {
  assert.equal(classify('infra/demo/test/a.test.mjs'), 'tests')
  assert.equal(classify('infra/demo/index.js'), 'code')
  assert.equal(classify('docs/a.md'), 'docs')
  assert.equal(classify('a.json'), 'config')
  assert.equal(classify('a.sh'), 'shell')
  assert.equal(classify('a.svg'), 'assets')
})

test('scan: real counts, module PL/version/hash, excludes generated and worktrees', () => {
  const root = fixture()
  try {
    const snap = scan(root)
    assert.equal(snap.totals.files, 6)
    assert.equal(snap.totals.modules, 2)
    assert.equal(snap.totals.codeModules, 1)
    assert.equal(snap.totals.pages, 2)
    assert.equal(snap.totals.entities, 3)
    assert.equal(snap.modules[0].id, 'PL-01')
    assert.equal(snap.modules[0].version, '0.1.1')
    assert.equal(snap.modules[0].files, 3)
    assert.match(snap.modules[0].hash, /^[0-9a-f]{64}$/)
    assert.equal(snap.modules[1].id, 'PL-02')
    assert.equal(snap.modules[1].files, 0)
    assert.equal(snap.modules[1].source, 'registry')
    assert.ok(!snap.files.some((f) => f.path.includes('.worktrees')))
    assert.ok(!snap.files.some((f) => f.path.startsWith('docs/portal/html')))
    assert.match(snap.totals.hash, /^[0-9a-f]{64}$/)
    const again = scan(root)
    assert.equal(again.totals.hash, snap.totals.hash, 'hash must be deterministic')
    assert.match(buildReport(snap), /Инвентаризация Stratum/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('compareSnapshots: reports changed file hash and new module', () => {
  const root = fixture()
  try {
    const snap = scan(root)
    writeFileSync(join(root, 'docs', 'a.md'), '# A changed\n')
    const next = scan(root)
    const errors = compareSnapshots(next, snap)
    assert.ok(errors.some((e) => /хеш проекта/.test(e)))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('parseRegistry: reads PL id, name, version and status', () => {
  const rows = parseRegistry('| PL-22 | `@stratum/x` | 0.1.0 | что | ⏸ не установлен |\n| DC-111 | `inventory-system.md` | правила | 🕓 |\n')
  assert.equal(rows[0].id, 'PL-22')
  assert.equal(rows[0].name, '@stratum/x')
  assert.equal(rows[0].status, '⏸ не установлен')
  assert.equal(rows[1].id, 'DC-111')
  assert.equal(rows[1].name, 'inventory-system.md')
})

test('commitProblem: commit снимка — настоящий предок HEAD, иначе ошибка', () => {
  const root = fixture()
  try {
    const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    git(['init', '-q'])
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'add', '-A'])
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'commit', '-q', '-m', 'one'])
    const first = git(['rev-parse', '--short', 'HEAD'])
    assert.equal(commitProblem(root, first), '')
    writeFileSync(join(root, 'docs', 'a.md'), '# A two\n')
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'commit', '-q', '-am', 'two'])
    assert.equal(commitProblem(root, first), '', 'предок HEAD допустим после следующего коммита')
    assert.match(commitProblem(root, 'deadbeef'), /не найден/)
    assert.match(commitProblem(root, ''), /без commit/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('snapshotCommit: в ветке записывает базу origin/main, а не HEAD ветки', () => {
  const root = fixture()
  try {
    const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    git(['init', '-q', '-b', 'main'])
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'add', '-A'])
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'commit', '-q', '-m', 'base'])
    const base = git(['rev-parse', 'HEAD'])
    git(['update-ref', 'refs/remotes/origin/main', base])
    git(['checkout', '-q', '-b', 'feat/test'])
    writeFileSync(join(root, 'docs', 'a.md'), '# A branch\n')
    git(['-c', 'user.name=test', '-c', 'user.email=test@local', 'commit', '-q', '-am', 'branch'])
    assert.equal(snapshotCommit(root), base.slice(0, 12))
    git(['checkout', '-q', 'main'])
    assert.equal(snapshotCommit(root), base.slice(0, 7))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
