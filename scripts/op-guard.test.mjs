import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(repo, 'scripts/op-guard.sh')
const run = (args) => spawnSync('bash', [script, ...args], { encoding: 'utf8' })

test('op-guard: успешная операция пишет ok и не откатывает', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'op-guard-'))
  const journal = path.join(dir, 'journal.log')
  const r = run(['--name', 'ok', '--backup', `touch '${dir}/bak'`, '--run', `touch '${dir}/run'`, '--verify', `test -f '${dir}/run'`, '--rollback', `rm -f '${dir}/run'`, '--journal', journal])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(existsSync(path.join(dir, 'run')))
  assert.match(readFileSync(journal, 'utf8'), /\tok\tok$/m)
})

test('op-guard: провал проверки запускает откат', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'op-guard-'))
  const journal = path.join(dir, 'journal.log')
  const r = run(['--name', 'verify', '--backup', `touch '${dir}/bak'`, '--run', `touch '${dir}/run'`, '--verify', 'false', '--rollback', `rm -f '${dir}/run'`, '--journal', journal])
  assert.equal(r.status, 5, r.stderr)
  assert.equal(existsSync(path.join(dir, 'run')), false)
  assert.match(readFileSync(journal, 'utf8'), /\tfail-verify-rollback-ok\tverify$/m)
})

test('op-guard: провал бэкапа не запускает run', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'op-guard-'))
  const journal = path.join(dir, 'journal.log')
  const r = run(['--name', 'backup', '--backup', 'false', '--run', `touch '${dir}/run'`, '--verify', 'true', '--rollback', 'true', '--journal', journal])
  assert.equal(r.status, 2, r.stderr)
  assert.equal(existsSync(path.join(dir, 'run')), false)
  assert.match(readFileSync(journal, 'utf8'), /\tfail-backup\tbackup$/m)
})

test('op-guard: провал run и отката — код 4', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'op-guard-'))
  const journal = path.join(dir, 'journal.log')
  const r = run(['--name', 'rollback-fail', '--backup', 'true', '--run', 'false', '--verify', 'true', '--rollback', 'false', '--journal', journal])
  assert.equal(r.status, 4, r.stderr)
  assert.match(readFileSync(journal, 'utf8'), /\tfail-run-rollback-fail\trollback-fail$/m)
})
