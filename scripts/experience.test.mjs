import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(repo, 'scripts/experience.mjs')
const run = (args) => spawnSync('node', [script, ...args], { encoding: 'utf8' })

test('experience: реестр целый и пути проверок существуют', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /опыт: \d+ записей, проверки на месте/)
})

test('experience: поиск находит урок про handoff', () => {
  const r = run(['--query', 'handoff'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /handoff-short —/)
})
