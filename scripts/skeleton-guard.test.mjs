import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkeletonGuard, checkPlanContract, checkRequiredFiles, PLAN_CONTRACT } from './skeleton-guard.mjs'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')

test('репозиторий проходит скелет-гейт целиком', () => {
  const res = runSkeletonGuard(ROOT)
  assert.equal(res.ok, true, res.results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.detail}`).join('\n'))
  assert.deepEqual(res.results.map((r) => r.name), ['required_files', 'plan_contract', 'skills', 'plugin_versions', 'context_budget'])
})

test('канон плана: пропавшая фраза ловится по файлу', () => {
  const root = mkdtempSync(join(tmpdir(), 'skeleton-'))
  mkdirSync(join(root, '.agents', 'skills', 'goal-plan'), { recursive: true })
  mkdirSync(join(root, 'docs'), { recursive: true })
  for (const { file, must } of PLAN_CONTRACT) {
    const full = join(root, file)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, must.join('\n') + '\n')
  }
  assert.equal(checkPlanContract(root).ok, true)
  writeFileSync(join(root, 'AGENTS.md'), 'без канона\n')
  const res = checkPlanContract(root)
  assert.equal(res.ok, false)
  assert.match(res.detail, /AGENTS\.md: нет канона/)
})

test('required files: отсутствующий файл виден в детали', () => {
  const root = mkdtempSync(join(tmpdir(), 'skeleton-'))
  const res = checkRequiredFiles(root)
  assert.equal(res.ok, false)
  assert.match(res.detail, /AGENTS\.md/)
})
