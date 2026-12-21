import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { snapshot } from '../index.js'

function root() {
  const dir = mkdtempSync(join(tmpdir(), 'spiral-noai-'))
  mkdirSync(join(dir, 'docs', 'rules'), { recursive: true })
  mkdirSync(join(dir, 'docs', 'tools'), { recursive: true })
  mkdirSync(join(dir, 'docs', 'history'), { recursive: true })
  writeFileSync(join(dir, 'docs', 'rules', 'registry.json'), JSON.stringify({ rules: [{ id: 'R-27', rule: 'Без ИИ в шаге' }] }))
  writeFileSync(join(dir, 'docs', 'tools', 'registry.json'), JSON.stringify([{ id: 'session-ai-review', title: 'Итог шага/сессии', entry: 'scripts/session-ai-review.mjs', cost: '0 токенов' }]))
  return dir
}

test('noAi snapshot: правило R-27, инструмент и последний итог сессии', () => {
  const dir = root()
  writeFileSync(join(dir, 'docs', 'history', '2026-12-18-session-ai-review-abc.md'), '# Итог\nБез ИИ: тест\n')
  const data = snapshot(dir, Date.now())
  assert.equal(data.version, '0.11.2')
  assert.equal(data.noAi.rule.id, 'R-27')
  assert.equal(data.noAi.tool.id, 'session-ai-review')
  assert.match(data.noAi.latest.file, /session-ai-review-abc\.md$/)
  assert.match(data.noAi.latest.excerpt, /Без ИИ: тест/)
})

test('noAi: свежий файл сессии важнее старого базового файла того же дня', () => {
  const dir = root()
  const base = join(dir, 'docs', 'history', '2026-12-18-session-ai-review.md')
  const fresh = join(dir, 'docs', 'history', '2026-12-18-session-ai-review-sessiond7d7a.md')
  writeFileSync(base, '# старый\n')
  writeFileSync(fresh, '# свежий\n')
  const old = new Date(Date.now() - 60000)
  utimesSync(base, old, old)
  const data = snapshot(dir, Date.now())
  assert.match(data.noAi.latest.file, /sessiond7d7a\.md$/)
  assert.match(data.noAi.latest.excerpt, /свежий/)
})
