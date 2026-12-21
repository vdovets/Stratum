import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectAgents, formatReport } from './agents-audit.mjs'

test('inspectAgents: показывает репо, глобальный AGENTS, скиллы и экономию', () => {
  const root = mkdtempSync(join(tmpdir(), 'agents-audit-root-'))
  const home = mkdtempSync(join(tmpdir(), 'agents-audit-home-'))
  writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## Язык\nРусский — `docs/x.md`.\n')
  writeFileSync(join(home, 'AGENTS.md'), '<!-- goal-plan-standard:start -->\nправило\n<!-- goal-plan-standard:end -->\n')
  const skillDir = join(root, '.agents', 'skills', 'demo')
  mkdirSync(skillDir, { recursive: true })
  writeFileSync(join(skillDir, 'SKILL.md'), '---\nname: demo\ndescription: Демо-скилл\n---\n# Демо\n')
  const a = inspectAgents({ root, home, targetBytes: 100, baselineBytes: 1000 })
  assert.equal(a.repo.bytes, Buffer.byteLength('# AGENTS\n\n## Язык\nРусский — `docs/x.md`.\n'))
  assert.equal(a.repo.sections, 1)
  assert.equal(a.repo.savedBytes, 1000 - a.repo.bytes)
  assert.equal(a.global.bytes, Buffer.byteLength('<!-- goal-plan-standard:start -->\nправило\n<!-- goal-plan-standard:end -->\n'))
  assert.deepEqual(a.injections.blocks, ['goal-plan-standard'])
  assert.equal(a.skills.count, 1)
  assert.ok(a.skills.chars > 0)
  assert.equal(a.totalTokens, a.repo.tokens + a.injections.tokens)
  assert.match(formatReport(a), /глобальный ~\/.dsh\/AGENTS.md/)
  assert.match(formatReport(a), /скиллы\/инъекции: 1 шт\./)
})

test('inspectAgents: отмечает превышение цели и лимита', () => {
  const root = mkdtempSync(join(tmpdir(), 'agents-audit-over-'))
  const home = mkdtempSync(join(tmpdir(), 'agents-audit-home-'))
  writeFileSync(join(root, 'AGENTS.md'), 'x'.repeat(17000))
  const a = inspectAgents({ root, home, targetBytes: 8192, baselineBytes: 15225 })
  assert.equal(a.repo.overTarget, true)
  assert.equal(a.ok, false)
  assert.match(formatReport(a), /выше цели/)
  assert.match(formatReport(a), /ошибки:/)
})
