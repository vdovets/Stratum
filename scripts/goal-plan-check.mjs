#!/usr/bin/env node
/**
 * @file scripts/goal-plan-check.mjs
 * @role Машинная проверка стандарта «цель и план на каждом ходу»: читает журнал
 *       сессии DSH и требует у каждого прямого хода человека успешную цель и
 *       успешно записанный план до первой рабочей работы.
 * @usage node scripts/goal-plan-check.mjs [--session <часть id>] [--file <журнал>]
 *        [--home <DSH_HOME>] [--json]
 * @invariants Только читает журнал; содержимое реплик не печатает — только
 *             номера ходов и имена инструментов. Успех определяется событиями
 *             goal/change и todo/write, а не вызовом инструмента. Субагентская
 *             сессия (subagent/descriptor) не судится: ей цель недоступна.
 * @exports analyzeGoalPlan, goalPlanReport, formatReport, pickJournal
 */
import { readFileSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'
import { collectSessionFiles } from './recall.mjs'

const DEFAULT_HOME = process.env.DSH_HOME || join(process.env.HOME || '/root', '.dsh')

/** Инструменты рамки: вызов до них не считается началом рабочей работы. */
export const META_TOOLS = new Set(['create_goal', 'update_goal', 'get_goal', 'todo_write', 'exit_plan_mode'])

function parseEvents(rawText) {
  const events = []
  for (const line of String(rawText || '').split('\n').filter(Boolean)) {
    try {
      const ev = JSON.parse(line)
      if (ev && typeof ev === 'object') events.push(ev)
    } catch { /* битая строка журнала не должна ронять проверку */ }
  }
  return events
}

function planText(item) {
  const value = item?.content ?? item?.text ?? item?.title ?? ''
  return String(value).replace(/\s+/g, ' ').trim().toLowerCase()
}

function planShapeViolation(todos) {
  if (!Array.isArray(todos)) return 'план: todo/write без списка пунктов'
  if (todos.length < 3 || todos.length > 7) return `план: ${todos.length} пунктов, нужно 3–7`
  const seen = new Set()
  for (const item of todos) {
    const key = planText(item)
    if (!key) continue
    if (seen.has(key)) return `план: повторяющийся пункт «${key}»`
    seen.add(key)
  }
  const last = planText(todos[todos.length - 1])
  if (!/^портал/.test(last)) return 'план: последний пункт должен начинаться с «Портал: …»'
  if (!/продуктовых правок нет/.test(last)) {
    const penultimate = planText(todos[todos.length - 2])
    if (!/итог сессии|ии\/математика/.test(penultimate)) return 'план: предпоследний пункт — «Итог сессии: ИИ/математика»'
  }
  return ''
}

/**
 * Разбор журнала: по каждому ходу — был ли прямой человек, была ли активная
 * цель на старте, успешно ли создана/возобновлена цель, успешно ли записан план
 * и не началась ли работа раньше рамки. Текст сообщений в результат не попадает.
 */
export function analyzeGoalPlan(rawText) {
  const events = parseEvents(rawText)
  if (events.some((ev) => ev.type === 'subagent/descriptor')) {
    return {
      ok: true,
      subagent: true,
      humanTurns: 0,
      goalTurns: 0,
      planTurns: 0,
      violations: [],
      turns: [],
    }
  }

  const turns = []
  const byTurn = new Map()
  let current = null
  let activeGoal = false

  const row = (turn) => {
    if (byTurn.has(turn)) return byTurn.get(turn)
    const item = {
      turn,
      human: false,
      goalAtStart: activeGoal,
      goalReady: activeGoal,
      goalInTurn: false,
      createdGoal: false,
      todoWrite: false,
      planItems: null,
      planShape: '',
      planMode: false,
      firstWorkTool: null,
      frameBeforeWork: null,
    }
    byTurn.set(turn, item)
    turns.push(item)
    return item
  }

  for (const ev of events) {
    if (ev.type === 'turn/start') {
      const turn = ev.data?.turn
      if (typeof turn === 'number') current = row(turn)
      continue
    }
    if (ev.type === 'user/message') {
      if (ev.data?.source?.kind !== 'user') continue
      const turn = ev.data?.turn ?? current?.turn
      if (typeof turn === 'number') row(turn).human = true
      continue
    }
    if (ev.type === 'goal/change') {
      const phase = ev.data?.goal?.phase
      activeGoal = phase === 'active'
      const turn = current?.turn
      if (typeof turn === 'number') {
        const item = row(turn)
        if (phase === 'active') {
          item.createdGoal = true
          item.goalReady = true
          item.goalInTurn = true
        }
      }
      continue
    }
    if (ev.type === 'todo/write') {
      const turn = current?.turn
      if (typeof turn !== 'number') continue
      const item = row(turn)
      item.todoWrite = true
      item.planItems = ev.data?.todos ?? null
      item.planShape = planShapeViolation(ev.data?.todos)
      continue
    }
    if (ev.type !== 'tool/call') continue
    const turn = ev.data?.turn ?? current?.turn
    if (typeof turn !== 'number') continue
    const item = row(turn)
    const name = String(ev.data?.name || '')
    if (name === 'exit_plan_mode') item.planMode = true
    if (META_TOOLS.has(name)) continue
    if (item.firstWorkTool === null) {
      item.firstWorkTool = name
      item.frameBeforeWork = item.goalReady && item.todoWrite
    }
  }

  const violations = []
  for (const item of turns) {
    if (!item.human) continue
    if (!item.goalAtStart && !item.createdGoal) {
      violations.push({ turn: item.turn, kind: 'goal', detail: 'нет цели: успешного goal/change с активной целью не было и активной цели на старте не было' })
    }
    if (!item.todoWrite && !item.planMode) {
      violations.push({ turn: item.turn, kind: 'plan', detail: 'нет плана: событие todo/write не записано' })
    } else if (item.planShape) {
      violations.push({ turn: item.turn, kind: 'plan-shape', detail: item.planShape })
    }
    if (item.firstWorkTool && item.frameBeforeWork === false) {
      violations.push({
        turn: item.turn,
        kind: 'order',
        detail: `работа «${item.firstWorkTool}» началась до успешной цели и плана`,
      })
    }
  }

  const humanTurns = turns.filter((item) => item.human).length
  return {
    ok: violations.length === 0,
    subagent: false,
    humanTurns,
    goalTurns: turns.filter((item) => item.human && (item.goalAtStart || item.createdGoal)).length,
    planTurns: turns.filter((item) => item.human && (item.todoWrite || item.planMode)).length,
    violations,
    turns: turns.map((item) => ({
      turn: item.turn,
      human: item.human,
      goalAtStart: item.goalAtStart,
      createdGoal: item.createdGoal,
      todoWrite: item.todoWrite,
      planItems: Array.isArray(item.planItems) ? item.planItems.length : null,
      planMode: item.planMode,
      firstWorkTool: item.firstWorkTool,
    })),
  }
}

/** Выбрать журнал: указанный файл, часть id сессии или самый свежий. */
export function pickJournal({ home = DEFAULT_HOME, session = '', file = '' } = {}) {
  if (file) return file
  const files = collectSessionFiles(home)
  if (!files.length) return null
  if (session) {
    const hit = files.find((item) => item.includes(session) || basename(dirname(item)).includes(session))
    return hit || null
  }
  return [...files].sort((a, b) => statMtime(b) - statMtime(a))[0]
}

function statMtime(file) {
  try { return statSync(file).mtimeMs } catch { return 0 }
}

/** Отчёт по журналу: разбор без вывода содержимого реплик. */
export function goalPlanReport({ home = DEFAULT_HOME, session = '', file = '' } = {}) {
  const journal = pickJournal({ home, session, file })
  if (!journal) return null
  const buf = readFileSync(journal)
  const text = /\.zstd$/.test(journal)
    ? zlib.zstdDecompressSync(buf).toString('utf8')
    : buf.toString('utf8')
  return {
    session: basename(dirname(journal)),
    file: journal,
    ...analyzeGoalPlan(text),
  }
}

export function formatReport(report) {
  if (!report) return 'цель и план: журнал сессии не найден'
  if (report.subagent) return `сессия: ${report.session}\nсубагентская сессия — проверка цели и плана не применяется`
  const lines = [
    `сессия: ${report.session}`,
    `прямых ходов: ${report.humanTurns}, нарушений: ${report.violations.length}`,
  ]
  for (const item of report.violations) {
    lines.push(`  ход ${item.turn}: ${item.detail}`)
  }
  if (report.ok) lines.push('цель и план: чисто')
  return lines.join('\n')
}

export function main(argv = process.argv.slice(2)) {
  const opt = (name, fallback = '') => {
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/goal-plan-check.mjs [--session <id>] [--file <журнал>] [--home <dir>] [--json]')
    return 0
  }
  const report = goalPlanReport({
    home: opt('--home', DEFAULT_HOME),
    session: opt('--session'),
    file: opt('--file'),
  })
  if (argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(formatReport(report))
  }
  if (!report) return 2
  return report.ok ? 0 : 1
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) process.exit(main())
