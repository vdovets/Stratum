/**
 * @file scripts/pr-ready.test.mjs
 * @role Предполётный прогон: шаги, отказ и общий итог.
 * @uses scripts/pr-ready.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { STEPS, run } from './pr-ready.mjs'

test('по умолчанию — пять локальных гейтов, без сети', () => {
  assert.deepEqual(STEPS.map((s) => s.name), ['снимок претензий', 'индекс сессий', 'снимок релизов', 'карточки сессий', 'живые ссылки'])
  const seen = []
  const result = run({ run: (step) => { seen.push(step.name); return { ok: true, out: '' } } })
  assert.equal(result.ok, true)
  assert.deepEqual(seen, STEPS.map((s) => s.name))
})

test('--network добавляет проверку версий и занятости', () => {
  const seen = []
  const result = run({ network: true, run: (step) => { seen.push(step.name); return { ok: true, out: '' } } })
  assert.equal(result.ok, true)
  assert.equal(seen.length, STEPS.length + 1)
  assert.equal(seen.at(-1), 'версии и занятость')
})

test('любой отказ — итог красный, шаги не бросают', () => {
  const result = run({
    run: (step) => ({ ok: step.name !== 'индекс сессий', out: step.name === 'индекс сессий' ? 'active.md расходится' : '' }),
  })
  assert.equal(result.ok, false)
  assert.equal(result.steps.find((s) => s.name === 'индекс сессий').ok, false)
  assert.match(result.steps.find((s) => s.name === 'индекс сессий').out, /расходится/)
})

test('скрипт на этом репозитории проходит (живой прогон)', () => {
  const result = run()
  assert.equal(result.ok, true, result.steps.filter((s) => !s.ok).map((s) => `${s.name}: ${s.out}`).join('\n'))
})
