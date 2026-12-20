import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeGoalPlan, formatReport, META_TOOLS } from './goal-plan-check.mjs'

const lines = (events) => events.map((ev) => JSON.stringify(ev)).join('\n')
const turn = (number) => ({ type: 'turn/start', data: { turn: number } })
const human = (number, text = 'вопрос') => ({
  type: 'user/message',
  data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
})
const injected = () => ({
  type: 'user/message',
  data: { source: { kind: 'agent-instructions' }, content: [{ type: 'text', text: 'AGENTS.md' }] },
})
const call = (number, name) => ({ type: 'tool/call', data: { turn: number, name } })
const goal = (phase, operation = 'create') => ({ type: 'goal/change', data: { operation, goal: { phase } } })
const WORK_PLAN = ['контекст и рамка', 'работа', 'проверки + точка сборки', 'стражи и публикация', 'итог сессии: ии/математика', 'портал: страница обновлена']
const todo = (items = WORK_PLAN) => ({
  type: 'todo/write',
  data: { todos: items.map((text) => ({ content: text, status: 'pending' })) },
})

test('чистый ход: успешная цель и план до первой работы', () => {
  const report = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'), todo(),
    call(1, 'bash'),
  ]))
  assert.equal(report.ok, true)
  assert.equal(report.humanTurns, 1)
  assert.equal(report.goalTurns, 1)
  assert.equal(report.planTurns, 1)
  assert.deepEqual(report.violations, [])
  assert.equal(report.turns[0].firstWorkTool, 'bash')
})

test('короткий вопрос без инструментов — оба нарушения видны', () => {
  const report = analyzeGoalPlan(lines([turn(1), human(1, 'просто вопрос')]))
  assert.equal(report.ok, false)
  assert.deepEqual(report.violations.map((v) => v.kind).sort(), ['goal', 'plan'])
  assert.equal(report.humanTurns, 1)
  assert.equal(report.goalTurns, 0)
  assert.equal(report.planTurns, 0)
})

test('работа началась раньше плана — нарушение порядка', () => {
  const report = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'bash'),
    call(1, 'todo_write'), todo(),
  ]))
  assert.equal(report.ok, false)
  assert.deepEqual(report.violations.map((v) => v.kind), ['order'])
  assert.match(report.violations[0].detail, /bash/)
})

test('успешная цель переходит в следующий ход, план нужен снова', () => {
  const events = [
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'), todo(),
    turn(2), human(2), call(2, 'todo_write'), todo(), call(2, 'read'),
  ]
  const report = analyzeGoalPlan(lines(events))
  assert.equal(report.ok, true)
  assert.equal(report.goalTurns, 2)

  const closed = analyzeGoalPlan(lines([
    ...events.slice(0, 6), goal('complete', 'complete'),
    turn(2), human(2), call(2, 'todo_write'), todo(), call(2, 'read'),
  ]))
  assert.equal(closed.ok, false)
  assert.equal(closed.violations.some((v) => v.turn === 2 && v.kind === 'goal'), true)
})

test('неудачный create_goal не засчитывается: нужен goal/change', () => {
  const report = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), call(1, 'todo_write'), todo(), call(1, 'bash'),
  ]))
  assert.equal(report.ok, false)
  assert.equal(report.violations.some((v) => v.kind === 'goal'), true)
  assert.equal(report.violations.some((v) => v.kind === 'order'), true)
})

test('пауза и возобновление через update_goal — штатный путь', () => {
  const report = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'), todo(),
    goal('paused', 'pause'),
    turn(2), human(2), call(2, 'update_goal'), goal('active', 'resume'),
    call(2, 'todo_write'), todo(), call(2, 'read'),
  ]))
  assert.equal(report.ok, true)
})

test('план проверяется на 3–7 пунктов и повторы', () => {
  const tooShort = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'),
    todo(['раз', 'два']),
  ]))
  assert.equal(tooShort.ok, false)
  assert.equal(tooShort.violations[0].kind, 'plan-shape')

  const repeated = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'),
    todo(['раз', 'раз', 'два']),
  ]))
  assert.equal(repeated.ok, false)
  assert.equal(repeated.violations[0].kind, 'plan-shape')
  assert.match(repeated.violations[0].detail, /повторяющийся/)
})

test('субагентская сессия не судится: цель ей недоступна', () => {
  const report = analyzeGoalPlan(lines([
    { type: 'subagent/descriptor', data: { name: 'sub' } },
    turn(1), human(1, 'делегированный промпт'), call(1, 'bash'),
  ]))
  assert.equal(report.ok, true)
  assert.equal(report.subagent, true)
  assert.equal(report.humanTurns, 0)
})

test('служебные сообщения не считаются ходом человека', () => {
  const report = analyzeGoalPlan(lines([turn(1), injected()]))
  assert.equal(report.ok, true)
  assert.equal(report.humanTurns, 0)
})

test('текст реплик не попадает в отчёт', () => {
  const marker = 'секретный-маркер-который-не-должен-попасть'
  const report = analyzeGoalPlan(lines([
    turn(1), human(1, marker), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'), todo(),
  ]))
  assert.equal(JSON.stringify(report).includes(marker), false)
  assert.equal(formatReport({ ...report, session: 's1' }).includes(marker), false)
})
test('plan mode: план утверждается через exit_plan_mode', () => {
  const report = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'exit_plan_mode'),
  ]))
  assert.equal(report.ok, true)
})

test('набор инструментов рамки включает цель и план', () => {
  for (const name of ['create_goal', 'update_goal', 'get_goal', 'todo_write']) {
    assert.equal(META_TOOLS.has(name), true)
  }
  assert.equal(META_TOOLS.has('bash'), false)
})

test('план: последний пункт — «Портал: …», предпоследний — «Итог сессии: ИИ/математика»', () => {
  const noPortal = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'),
    todo(['контекст', 'работа', 'проверки', 'итог сессии: ии/математика', 'уборка']),
  ]))
  assert.equal(noPortal.ok, false)
  assert.match(noPortal.violations[0].detail, /Портал/)

  const noReview = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'),
    todo(['контекст', 'работа', 'проверки', 'портал: страница обновлена']),
  ]))
  assert.equal(noReview.ok, false)
  assert.match(noReview.violations[0].detail, /Итог сессии/)

  const discussion = analyzeGoalPlan(lines([
    turn(1), human(1), call(1, 'create_goal'), goal('active'), call(1, 'todo_write'),
    todo(['суть', 'ответ', 'проверка', 'портал: продуктовых правок нет']),
  ]))
  assert.equal(discussion.ok, true, JSON.stringify(discussion.violations))
})
