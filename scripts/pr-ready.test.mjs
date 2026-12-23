/**
 * @file scripts/pr-ready.test.mjs
 * @role Предполётный прогон: шаги, отказ и общий итог.
 * @uses scripts/pr-ready.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { STEPS, run } from './pr-ready.mjs'

test('по умолчанию — девятнадцать локальных гейтов, без сети', () => {
  assert.deepEqual(STEPS.map((s) => s.name), ['снимок претензий', 'индекс сессий', 'снимок релизов', 'карточки сессий', 'доказательства утверждений', 'живые ссылки', 'решения (expert gate)', 'структура документов', 'журнал инцидентов', 'норма корпуса', 'проекции change record', 'правило «сначала софт»', 'скилы (фронтматтер)', 'скелет (правила/скилы/плагины)', 'реестр скриптов', 'карты портала', 'Простыми словами', 'приёмка лёгкой памяти', 'счётчики дел'])
  const seen = []
  const result = run({ run: (step) => { seen.push(step.name); return { ok: true, out: '' } } })
  assert.equal(result.ok, true)
  assert.deepEqual(seen, STEPS.filter((s) => s.name !== 'решения (expert gate)').map((s) => s.name))
})

test('--network добавляет проверку версий и занятости', () => {
  const seen = []
  const result = run({ network: true, run: (step) => { seen.push(step.name); return { ok: true, out: '' } } })
  assert.equal(result.ok, true)
  assert.equal(seen.length, STEPS.length)
  assert.equal(seen.at(-1), 'версии и занятость')
})

test('скоупы: own — только свой дифф, repo — витрина, all — оба слоя', () => {
  const own = run({ scope: 'own', files: ['docs/sessions/a.md', 'scripts/x.mjs'], run: (step) => ({ ok: step.name !== 'карточки сессий', out: 'карточка на 42 строки' }) })
  assert.deepEqual(own.steps.map((step) => step.name), ['карточки сессий', 'доказательства утверждений', 'решения (expert gate)', 'проекции change record', 'правило «сначала софт»', 'скилы (фронтматтер)', 'скелет (правила/скилы/плагины)', 'реестр скриптов', 'карты портала', 'Простыми словами', 'приёмка лёгкой памяти', 'счётчики дел'])
  assert.equal(own.ok, false, 'свой слой блокирует')
  assert.equal(own.steps[0].ok, false)

  const ownSkip = run({ scope: 'own', files: ['scripts/x.mjs'], run: () => ({ ok: true, out: '' }) })
  assert.match(ownSkip.steps[0].out, /нет — шаг пропущен/, 'без карточек в диффе шаг пропускается')
  assert.match(ownSkip.steps[1].out, /нет — шаг пропущен/, 'без документов в диффе шаг доказательств пропускается')
  assert.match(ownSkip.steps[2].out, /решений в диффе нет/, 'без решений в диффе шаг idea-gate пропускается')
  const decSeen = []
  const decRun = run({ scope: 'own', files: ['docs/decisions/2026-12-18-x.md'], run: (step) => { if (step.name === 'решения (expert gate)') decSeen.push(step.args); return { ok: true, out: '' } } })
  assert.equal(decRun.ok, true)
  assert.deepEqual(decSeen[0], ['--check-file', 'docs/decisions/2026-12-18-x.md'])

  const map = run({ scope: 'own', files: ['docs/knowledge-map.md'], run: (step) => ({ ok: step.name !== 'приёмка лёгкой памяти', out: step.name === 'приёмка лёгкой памяти' ? '5/8' : '' }) })
  assert.equal(map.steps.find((step) => step.name === 'приёмка лёгкой памяти').ok, false, 'правка карты запускает приёмку')
  const mapSkip = run({ scope: 'own', files: ['docs/other.md'], run: () => ({ ok: true, out: '' }) })
  assert.match(mapSkip.steps.find((step) => step.name === 'приёмка лёгкой памяти').out, /шаг пропущен/)

  const repo = run({ scope: 'repo', soft: true, run: () => ({ ok: false, out: 'чужая карточка' }) })
  assert.deepEqual(repo.steps.map((step) => step.name), ['снимок претензий', 'индекс сессий', 'снимок релизов', 'живые ссылки', 'структура документов', 'журнал инцидентов', 'норма корпуса'])
  assert.equal(repo.ok, true, 'мягкий режим не блокирует')
  assert.equal(repo.steps.every((step) => !step.ok), true, 'но замечания видит')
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
