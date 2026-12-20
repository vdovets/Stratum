import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installGlobalAgents, upsertGlobalAgents, START, END, STANDARD } from './install-global-goal-plan.mjs'

test('чистый файл получает управляемый блок стандарта', () => {
  const out = upsertGlobalAgents('')
  assert.match(out, new RegExp(START))
  assert.match(out, new RegExp(END))
  assert.match(out, /цель и план/i);
  assert.match(out, /Итог сессии: ИИ\/математика/)
})

test('чужие правила сохраняются, стандарт добавляется блоком', () => {
  const out = upsertGlobalAgents('# Мои правила\n\n- не трогать прод\n')
  assert.match(out, /не трогать прод/)
  assert.match(out, new RegExp(START))
  assert.match(out, new RegExp(END))
})

test('повторный upsert идемпотентен и не дублирует блок', () => {
  const once = upsertGlobalAgents('')
  const twice = upsertGlobalAgents(once)
  assert.equal(twice, once)
  assert.equal((twice.match(new RegExp(START, 'g')) || []).length, 1)
})

test('install без apply не пишет, с apply — пишет', () => {
  const dir = mkdtempSync(join(tmpdir(), 'goal-plan-'))
  try {
    const dry = installGlobalAgents({ home: dir })
    assert.equal(dry.changed, true)
    assert.equal(dry.applied, false)
    const applied = installGlobalAgents({ home: dir, apply: true })
    assert.equal(applied.applied, true)
    const text = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
    assert.match(text, new RegExp(START))
    assert.match(text, new RegExp(END))
    assert.match(text, /plan mode/)
    assert.equal(installGlobalAgents({ home: dir, apply: true }).changed, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('стандарт в репозитории и установленный — один текст', () => {
  assert.match(STANDARD, /3–5 пунктов для вопроса\/обсуждения/)
  assert.match(STANDARD, /Итог сессии: ИИ\/математика/)
  assert.match(STANDARD, /exit_plan_mode/)
})
