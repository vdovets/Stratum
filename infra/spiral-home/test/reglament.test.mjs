import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadReglament, classifyTask, runsPerMonth, toOnCalendar, buildProposal, estimateSavings, parseRuns } from '../reglament.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'reglament-root-'))
  const home = mkdtempSync(join(tmpdir(), 'reglament-home-'))
  mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
  mkdirSync(join(root, 'infra', 'reglament'), { recursive: true })
  mkdirSync(join(root, 'inbox', 'reglament', 'logs'), { recursive: true })
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'infra', 'reglament', 'pr-behind.service'), '[Unit]\nDescription=x\n[Service]\nExecStart=/bin/true\n')
  writeFileSync(join(root, 'infra', 'reglament', 'pr-behind.timer'), '[Unit]\nDescription=x\n[Timer]\nOnCalendar=*-*-* *:15:00\nUnit=pr-behind.service\n')
  writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [
    { id: 'pr-behind', title: 'Догон PR', kind: 'host', unit: 'pr-behind.timer', schedule: 'каждый час :15', command: 'node scripts/pr-update-all.mjs --apply' },
    { id: 'story', title: 'Текстовый выпуск', kind: 'dsh', sessionTitle: 'Дневной выпуск', schedule: 'ежедневно 00:00 и 12:00', command: 'docs/prompt.md' },
    { id: 'watch', title: 'Механическая сводка', kind: 'dsh', sessionTitle: 'Сводка', schedule: 'ежедневно 09:00', command: 'node scripts/report.mjs --tg' },
  ] }))
  writeFileSync(join(root, 'docs', 'tasks', 'status.json'), JSON.stringify({ tasks: [{ id: 'pr-behind', lastRun: '2026-12-21T10:00:00Z', status: 'ok', requests: 0 }] }))
  writeFileSync(join(root, 'docs', 'tasks', 'savings-baseline.json'), JSON.stringify({ takenAt: '2026-12-16', windowDays: 14, newSessionPrompt: 8550, totals: { requests: 100, avgPrompt: 1000, input: 50, cacheRead: 950, output: 200 } }))
  writeFileSync(join(root, 'inbox', 'reglament', 'runs.jsonl'), JSON.stringify({ ts: new Date().toISOString(), task: 'pr-behind', code: 0 }) + '\n' + JSON.stringify({ ts: new Date().toISOString(), task: 'pr-behind', code: 1 }) + '\n')
  writeFileSync(join(root, 'inbox', 'reglament', 'logs', 'pr-behind.log'), 'ok\n')
  writeFileSync(join(root, 'var', 'reglament-savings.json'), JSON.stringify({ schema: 'reglament-savings/1', scheduled: { before: { sessions: 13, sharePct: 5.8 }, after: { sessions: 11, sharePct: 3.3 } } }))
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages', 'schedule.json'), JSON.stringify({ tables: { tasks: {
    s1: { status: 'active', record: { id: 's1', title: 'Дневной выпуск', rrule: 'RRULE:FREQ=DAILY;BYHOUR=0,12', prompt: 'секретный промт' } },
    s2: { status: 'active', record: { id: 's2', title: 'Механическая сводка', rrule: 'RRULE:FREQ=DAILY' } },
    s3: { status: 'ended', record: { id: 's3', title: 'Старое' } },
  } } }))
  return { root, home }
}

test('classifyTask/runsPerMonth/toOnCalendar: механика только один скрипт без текста', () => {
  assert.equal(classifyTask({ kind: 'dsh', command: 'node scripts/report.mjs --tg' }).mechanical, true)
  assert.equal(classifyTask({ kind: 'dsh', command: 'scripts/journal-deploy.sh + publish' }).mechanical, false)
  assert.equal(classifyTask({ kind: 'dsh', command: 'docs/prompt.md' }).mechanical, false)
  assert.equal(classifyTask({ kind: 'host', command: 'x' }).mode, 'script')
  assert.equal(runsPerMonth('каждый час :15'), 720)
  assert.equal(runsPerMonth('ежедневно 00:00 и 12:00'), 60)
  assert.equal(runsPerMonth('воскресенье 10:00'), 4)
  assert.equal(toOnCalendar('каждый час :15'), '*-*-* *:15:00')
  assert.equal(toOnCalendar('воскресенье 10:00'), 'Sun *-*-* 10:00:00')
})

test('loadReglament: registry+status, DSH schedule_list без промтов, оценки, логи и экономия', () => {
  const { root, home } = fixture()
  const now = Date.now()
  const data = loadReglament(root, { home, now })
  assert.equal(data.schema, 'reglament/1')
  assert.equal(data.counts.tasks, 3)
  assert.equal(data.counts.host, 1)
  assert.equal(data.counts.dsh, 2)
  assert.equal(data.timers.length, 1)
  assert.equal(data.timers[0].unit, 'pr-behind.timer')
  assert.equal(data.tasks.find((t) => t.id === 'pr-behind').lastRun, '2026-12-21T10:00:00Z')
  assert.equal(data.dsh.total, 3)
  assert.equal(data.dsh.active.length, 2)
  assert.equal(data.dsh.ended, 1)
  assert.ok(!JSON.stringify(data).includes('секретный промт'))
  const watch = data.proposals.find((p) => p.taskId === 'watch')
  assert.equal(watch.mechanical, true)
  assert.equal(watch.duplicates.dshActive, true)
  assert.equal(watch.canCreate, false)
  assert.match(watch.blockedReason, /DSH-расписание/)
  const story = data.proposals.find((p) => p.taskId === 'story')
  assert.equal(story.mechanical, false)
  assert.match(story.blockedReason, /не механика/)
  assert.equal(data.savings.runs.total, 2)
  assert.equal(data.savings.runs.ok, 1)
  assert.equal(data.savings.runs.failed, 1)
  assert.equal(data.savings.estimate.wakeTokens, 8550)
  assert.ok(data.savings.estimate.usd > 0)
  assert.equal(data.savings.logs.mirror.length, 1)
  assert.equal(data.savings.scheduled.after.sharePct, 3.3)
  assert.match(data.savings.note, /оценка/)
})

test('buildProposal: шаблон infra/reglament, оценка прогонов × пробуждение, дубль таймера запрещён', () => {
  const { root, home } = fixture()
  const tasks = loadReglament(root, { home }).tasks
  const clean = { id: 'clean', title: 'Чистая механика', kind: 'dsh', schedule: 'ежедневно 09:00', command: 'node scripts/report.mjs --tg' }
  const p = buildProposal(root, clean, { tasks, dsh: { active: [] } })
  assert.equal(p.canCreate, true)
  assert.equal(p.unit, 'clean.timer')
  assert.match(p.serviceText, /ExecStart=\/bin\/bash \/srv\/stratum\/volume\/infra\/reglament\/run\.sh clean 'node scripts\/report\.mjs --tg'/)
  assert.match(p.timerText, /OnCalendar=\*-\*-\* 09:00:00/)
  assert.equal(p.estimate.runsPerMonth, 30)
  assert.equal(p.estimate.tokensPerMonth, 30 * 8550)
  assert.match(p.risk, /дубль/)
  assert.match(p.warning, /черновиком/)
  const dup = buildProposal(root, clean, { tasks, dsh: { active: [{ title: 'Чистая механика' }] } })
  assert.equal(dup.canCreate, false)
  assert.match(dup.blockedReason, /DSH/)
})

test('estimateSavings/parseRuns: пробуждение и полная оценка, окно отсекает старые запуски', () => {
  const runs = parseRuns('{"ts":"2026-12-20T00:00:00Z","task":"x","code":0}\n{"ts":"2026-12-10T00:00:00Z","task":"x","code":0}\n', '2026-12-15T00:00:00Z')
  assert.equal(runs.total, 1)
  const est = estimateSavings({ ok: 2 }, { totals: { requests: 10, avgPrompt: 1000, input: 100, cacheRead: 900, output: 200 } })
  assert.equal(est.runs, 2)
  assert.equal(est.wakeTokens, 2 * 8550)
  assert.equal(est.tokens, 2 * 1020)
  assert.ok(est.wakeUsd > 0 && est.usd > 0)
})


test("loadReglament watch: последняя проверка и история без сырых строк", () => {
  const { root, home } = fixture()
  writeFileSync(join(root, "inbox", "reglament", "watch-state.json"), JSON.stringify({ lastCheck: "2026-12-21T16:00:00Z", seen: { a: "x", b: "y" }, lastSnapshot: { total: 10, failed: 2 } }))
  writeFileSync(join(root, "inbox", "reglament", "watch-history.jsonl"), JSON.stringify({ ts: "2026-12-21T16:00:00Z", anomalies: 3, classes: { A: 0, B: 2, C: 1 }, tasks: ["pr-behind"], clerk: { ok: true, model: "m", tokens: 300 }, sent: ["telegram"], dry: false }) + "\n")
  const d = loadReglament(root, { home })
  assert.equal(d.watch.present, true)
  assert.equal(d.watch.seen, 2)
  assert.deepEqual(d.watch.lastSnapshot, { total: 10, failed: 2 })
  assert.equal(d.watch.history.length, 1)
  assert.equal(d.watch.history[0].classes.C, 1)
  assert.deepEqual(d.watch.history[0].sent, ["telegram"])
  assert.match(d.watch.note, /без сырых строк/)
})
