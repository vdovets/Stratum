/**
 * @file scripts/program-check.test.mjs
 * @role Карта программы: схема, доказательства, статусы, журнал.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { checkPlan } from './program-check.mjs'

function fixture({ item = {}, log = '', stages = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'program-'))
  mkdirSync(join(root, 'docs', 'program'), { recursive: true })
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'proof.md'), '# proof\n')
  const plan = {
    schema_version: 1,
    updated: new Date().toISOString(),
    stages: stages || [{
      id: 'E0',
      title: 'Шина',
      status: 'done',
      gate: 'тест',
      summary: 's',
      why: 'w',
      items: [{
        id: 'E0.1',
        title: 'Пункт',
        status: 'done',
        gate: 'g',
        summary: 's',
        why: 'w',
        flow: ['a', 'b', 'c', 'd'],
        evidence: ['docs/proof.md'],
        ...item,
      }],
    }],
    contours: [],
    decisions: [],
  }
  writeFileSync(join(root, 'docs', 'program', 'log.jsonl'), log)
  return { root, plan, logPath: join(root, 'docs', 'program', 'log.jsonl') }
}

test('чистая карта проходит', () => {
  const { root, plan, logPath } = fixture({
    log: '{"ts":"2026-12-14T00:00:00+03:00","item":"E0.1","from":"todo","to":"done"}\n',
  })
  const result = checkPlan(plan, { root, logPath, now: new Date(plan.updated) })
  assert.deepEqual(result.errors, [])
})

test('повтор id и неизвестный статус — ошибки', () => {
  const { root, plan, logPath } = fixture({ item: { status: 'нope' } })
  plan.stages.push({ ...plan.stages[0] })
  const result = checkPlan(plan, { root, logPath })
  assert.ok(result.errors.some((error) => error.includes('повтор id')))
  assert.ok(result.errors.some((error) => error.includes('неизвестен')))
})

test('done без доказательства и мёртвый путь — ошибки', () => {
  const { root, plan, logPath } = fixture()
  plan.stages[0].items[0].evidence = []
  const first = checkPlan(plan, { root, logPath })
  assert.ok(first.errors.some((error) => error.includes('done без evidence')))

  plan.stages[0].items[0].evidence = ['docs/nope.md']
  const second = checkPlan(plan, { root, logPath })
  assert.ok(second.errors.some((error) => error.includes('нет доказательства')))
})

test('битый log — ошибка, неизвестный пункт — ошибка', () => {
  const { root, plan, logPath } = fixture({ log: '{не json\n' })
  const broken = checkPlan(plan, { root, logPath })
  assert.ok(broken.errors.some((error) => error.includes('не JSON')))

  const { root: root2, plan: plan2, logPath: logPath2 } = fixture({
    log: '{"ts":"2026-12-14T00:00:00+03:00","item":"NOPE","to":"done"}\n',
  })
  const unknown = checkPlan(plan2, { root: root2, logPath: logPath2 })
  assert.ok(unknown.errors.some((error) => error.includes('неизвестный пункт')))
})

test('этап todo/doing при всех пунктах done/waived — ошибка', () => {
  const { root, plan, logPath } = fixture()
  plan.stages[0].status = 'doing'
  const result = checkPlan(plan, { root, logPath })
  assert.ok(result.errors.some((error) => error.includes('все пункты done/waived')))

  plan.stages[0].items[0].status = 'waived'
  plan.stages[0].status = 'done'
  assert.deepEqual(checkPlan(plan, { root, logPath }).errors, [])
})
