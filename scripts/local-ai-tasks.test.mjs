import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

test('local-ai-tasks: debts fallback is deterministic and exit 0 when toggles off', () => {
  const root = mkdtempSync(join(tmpdir(), 'ai-tasks-'))
  mkdirSync(join(root, 'inbox', 'duty'), { recursive: true })
  writeFileSync(join(root, 'inbox', 'duty', 'ledger.md'), '- [ ] P2. Первый долг\n- [x] Закрыт\n- [ ] P3. Второй долг\n')
  const r = spawnSync(process.execPath, ['scripts/local-ai-tasks.mjs', 'debts', '--root', root, '--json'], { encoding: 'utf8', timeout: 6000 })
  assert.equal(r.status, 0)
  const j = JSON.parse(r.stdout)
  assert.equal(j.localAi, false)
  assert.equal(j.fallback, true)
  assert.match(j.reason, /disabled-by-toggle|ollama:/)
  assert.match(j.draft, /Первый долг/)
  assert.match(j.draft, /Второй долг/)
  assert.equal(j.draft.includes('Закрыт'), false)
})

test('local-ai-tasks: facts accepts a file and falls back', () => {
  const root = mkdtempSync(join(tmpdir(), 'ai-tasks-'))
  const file = join(root, 'facts.txt')
  writeFileSync(file, 'Токен — абсолютная ценность. Гейт запускает проверки одним вызовом.')
  const r = spawnSync(process.execPath, ['scripts/local-ai-tasks.mjs', 'facts', '--file', file, '--root', root], { encoding: 'utf8', timeout: 6000, env: { ...process.env, OLLAMA_URL: 'http://127.0.0.1:9' } })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /фолбэк/)
  assert.match(r.stdout, /Токен/)
})

test('local-ai-tasks: bad task exits 2', () => {
  const r = spawnSync(process.execPath, ['scripts/local-ai-tasks.mjs', 'nope'], { encoding: 'utf8', timeout: 6000 })
  assert.equal(r.status, 2)
})


test('local-ai-tasks: --root value is not part of explain input', () => {
  const root = mkdtempSync(join(tmpdir(), 'ai-tasks-'))
  const r = spawnSync(process.execPath, ['scripts/local-ai-tasks.mjs', 'explain', '--root', root, 'что случилось', '--json'], { encoding: 'utf8', timeout: 6000 })
  assert.equal(r.status, 0)
  const j = JSON.parse(r.stdout)
  assert.equal(j.draft, 'что случилось')
  assert.equal(j.draft.includes(root), false)
})
