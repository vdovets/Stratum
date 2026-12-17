import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'agents-global-sync.sh')
const VALID = '<!-- goal-plan-standard:start -->\n<!-- owner-token-rule:start -->\n<!-- second-opinion-rule:start -->\n<!-- expert-gate-rule:start -->\n' + 'rules '.repeat(60) + '\n'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'agents-global-'))
  const source = join(dir, 'source.md')
  const target = join(dir, 'target.md')
  const backups = join(dir, 'backups')
  mkdirSync(backups)
  writeFileSync(source, VALID)
  writeFileSync(target, 'old rules\n', { mode: 0o600 })
  return { dir, source, target, backups }
}

function run(env, args, cwd = ROOT) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd,
    env: {
      ...process.env,
      AGENTS_GLOBAL_SOURCE: env.source,
      AGENTS_GLOBAL_PATH: env.target,
      AGENTS_GLOBAL_BACKUP_DIR: env.backups,
    },
    encoding: 'utf8',
  })
}

test('check reports differs and in-sync', () => {
  const a = setup()
  assert.notEqual(run(a, ['--check']).status, 0)
  writeFileSync(a.target, VALID)
  const r = run(a, ['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /синхронизировано/)
})

test('apply makes backup, installs source, preserves target mode', () => {
  const a = setup()
  const r = run(a, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(a.target, 'utf8'), VALID)
  assert.equal(statSync(a.target).mode & 0o777, 0o600)
  const b = readFileSync(r.stdout.match(/бэкап: (.+)/)[1].trim(), 'utf8')
  assert.equal(b, 'old rules\n')
})

test('apply refuses empty, truncated and missing source; target unchanged', () => {
  const a = setup()
  writeFileSync(a.source, '')
  const empty = run(a, ['--apply'])
  assert.notEqual(empty.status, 0)
  assert.match(empty.stderr, /пустой источник/)
  assert.equal(readFileSync(a.target, 'utf8'), 'old rules\n')
  writeFileSync(a.source, 'just text without required blocks\n')
  const truncated = run(a, ['--apply'])
  assert.notEqual(truncated.status, 0)
  assert.match(truncated.stderr, /нет обязательного блока/)
  assert.equal(readFileSync(a.target, 'utf8'), 'old rules\n')
  const missingTarget = spawnSync('bash', [SCRIPT, '--apply'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, AGENTS_GLOBAL_SOURCE: VALID_SOURCE, AGENTS_GLOBAL_PATH: join(a.dir, 'none.md'), AGENTS_GLOBAL_BACKUP_DIR: a.backups } })
  assert.notEqual(missingTarget.status, 0)
})

test('rollback restores previous content/mode and requires a backup', () => {
  const a = setup()
  const r = run(a, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  const backup = r.stdout.match(/бэкап: (.+)/)[1].trim()
  const bad = run(a, ['--rollback'])
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /нужен путь/)
  const rb = run(a, ['--rollback', backup])
  assert.equal(rb.status, 0, rb.stderr)
  assert.equal(readFileSync(a.target, 'utf8'), 'old rules\n')
  assert.equal(statSync(a.target).mode & 0o777, 0o600)
})

test('two applies create distinct backups; rollback of first returns original', () => {
  const a = setup()
  const r1 = run(a, ['--apply'])
  assert.equal(r1.status, 0, r1.stderr)
  const b1 = r1.stdout.match(/бэкап: (.+)/)[1].trim()
  writeFileSync(a.source, VALID + 'v2\n')
  const r2 = run(a, ['--apply'])
  assert.equal(r2.status, 0, r2.stderr)
  const b2 = r2.stdout.match(/бэкап: (.+)/)[1].trim()
  assert.notEqual(b1, b2)
  assert.equal(readFileSync(b1, 'utf8'), 'old rules\n')
  assert.equal(readFileSync(b2, 'utf8'), VALID)
  const rb = run(a, ['--rollback', b1])
  assert.equal(rb.status, 0, rb.stderr)
  assert.equal(readFileSync(a.target, 'utf8'), 'old rules\n')
})

test('works outside a git repository when env paths are set', () => {
  const a = setup()
  const r = run(a, ['--apply'], '/tmp')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(a.target, 'utf8'), VALID)
})

test('unknown mode fails', () => {
  const a = setup()
  const r = run(a, ['--bogus'])
  assert.notEqual(r.status, 0)
})

const VALID_SOURCE = join(ROOT, 'docs', 'agents-global.md')
