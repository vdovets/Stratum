/**
 * @file reglament — read-only снимок «Регламент → скрипты и Сэкономлено».
 * @role Читает docs/tasks/registry.json + docs/tasks/status.json, DSH
 *       schedule_list (storages/schedule.json), журнал запусков
 *       inbox/reglament/runs.jsonl, зеркала логов inbox/reglament/logs и
 *       /var/log/reglament-*.log, базовый замер savings-baseline.json и
 *       снимок scripts/reglament-report.mjs --write (var/reglament-savings.json).
 *       Ничего не пишет, сеть не трогает, секреты не читает.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const SCHEMA = 'reglament/1'
export const PRICES = { input: 0.30, cache: 0.006, output: 1.20 }
export const WAKE_TOKENS = 8550

function readJson(path) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}

export function parseRuns(text, sinceIso) {
  const result = { total: 0, ok: 0, failed: 0, byTask: {} }
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim()
    if (!s) continue
    let row
    try { row = JSON.parse(s) } catch { continue }
    if (!row || typeof row.ts !== 'string') continue
    if (sinceIso && row.ts < sinceIso) continue
    const ok = row.code === 0
    result.total += 1
    if (ok) result.ok += 1
    else result.failed += 1
    const task = String(row.task || 'unknown')
    result.byTask[task] = (result.byTask[task] || 0) + 1
  }
  return result
}

/** Оценка: стоимость пробуждения сессии (WAKE_TOKENS) и полная оценка по базе. */
export function estimateSavings(runs, baseline, wakeTokens = WAKE_TOKENS) {
  const t = baseline?.totals || {}
  const requests = t.requests || 0
  const prompt = t.avgPrompt || 0
  const outputPerRequest = requests ? (t.output || 0) / requests : 0
  const promptTotal = (t.input || 0) + (t.cacheRead || 0)
  const inputShare = promptTotal ? (t.input || 0) / promptTotal : 0
  const cacheShare = 1 - inputShare
  const perRunTokens = prompt + outputPerRequest
  const perRunUsd = (prompt * (inputShare * PRICES.input + cacheShare * PRICES.cache) + outputPerRequest * PRICES.output) / 1e6
  const wakePerRunUsd = wakeTokens * PRICES.input / 1e6
  return {
    runs: runs.ok,
    perRunTokens: Math.round(perRunTokens),
    perRunUsd,
    tokens: Math.round(perRunTokens * runs.ok),
    usd: perRunUsd * runs.ok,
    wakeTokens: Math.round(wakeTokens * runs.ok),
    wakeUsd: wakePerRunUsd * runs.ok,
    wakePerRunTokens: wakeTokens,
    assumptions: 'оценка: пробуждение сессии ≈ 8 550 токенов промпта (scripts/context-budget); полная оценка — средний промпт и выход из базового замера; цены DeepSeek Flash (пик): вход $0.30/M, кэш $0.006/M, выход $1.20/M',
    prices: PRICES,
  }
}

export function runsPerMonth(schedule) {
  const s = String(schedule || '').toLowerCase()
  const times = (s.match(/\d{1,2}:\d{2}/g) || []).length || 1
  if (/кажд.*час|hour/.test(s)) return 24 * 30
  if (/месяц|1-е число|ежемесяч/.test(s)) return times
  if (/воскрес|понедельник|вторник|сред|четверг|пятниц|суббот|недел/.test(s)) return Math.round(times * 4.33)
  return times * 30
}

export function toOnCalendar(schedule) {
  const s = String(schedule || '')
  const hm = /(\d{1,2}):(\d{2})/.exec(s)
  const onlyMin = /:(\d{2})\b/.exec(s)
  const hh = String(hm ? hm[1] : '03').padStart(2, '0')
  const mm = String(hm ? hm[2] : onlyMin ? onlyMin[1] : '00').padStart(2, '0')
  if (/кажд.*час/.test(s.toLowerCase())) return `*-*-* *:${mm}:00`
  const day = /воскрес/i.test(s) ? 'Sun' : /понедельник/i.test(s) ? 'Mon' : /пятниц/i.test(s) ? 'Fri' : '*'
  if (day !== '*') return `${day} *-*-* ${hh}:${mm}:00`
  return `*-*-* ${hh}:${mm}:00`
}

export function classifyTask(task) {
  const command = String(task.command || '').trim()
  const mechanical = /^(?:node|bash)\s+scripts\/[A-Za-z0-9_./-]+(?:\s+[-A-Za-z0-9_./:=]+)*$/.test(command) && !/[А-Яа-яЁё]/.test(command)
  const mode = task.kind === 'host' ? 'script' : mechanical ? 'script-candidate' : 'ai'
  return { mechanical, mode }
}

export function readDshSchedules(home = process.env.DSH_HOME || join(homedir(), '.dsh')) {
  const source = join(home, 'storages', 'schedule.json')
  if (!existsSync(source)) return { present: false, source, active: [], ended: 0, total: 0, note: 'schedule.json не найден' }
  const data = readJson(source)
  const table = data?.tables?.tasks
  const rows = Array.isArray(table) ? table : Object.values(table || {})
  const active = []
  let ended = 0
  for (const row of rows) {
    const rec = row?.record || {}
    const status = String(row?.status || rec.status || '')
    if (status === 'active') {
      active.push({ id: String(rec.id || row?.id || ''), title: String(rec.title || ''), rrule: String(rec.rrule || ''), scheduledAt: rec.scheduledAt || null, kind: String(rec.kind || '') })
    } else ended += 1
  }
  return { present: true, source, active, ended, total: rows.length, note: 'активные расписания DSH; промты не отдаются' }
}

export function readTasks(root) {
  const reg = readJson(join(root, 'docs', 'tasks', 'registry.json'))
  const rows = reg && Array.isArray(reg.tasks) ? reg.tasks : []
  const status = readJson(join(root, 'docs', 'tasks', 'status.json'))
  const byId = new Map((status?.tasks || []).filter((r) => r && r.id).map((r) => [r.id, r]))
  return rows
    .filter((t) => t && typeof t.id === 'string')
    .map((t) => {
      const st = byId.get(t.id) || {}
      const cls = classifyTask(t)
      return {
        id: String(t.id), title: String(t.title || t.id), kind: String(t.kind || ''), unit: String(t.unit || ''),
        schedule: String(t.schedule || ''), command: String(t.command || ''), note: String(t.note || ''),
        sessionTitle: String(t.sessionTitle || ''), lastRun: st.lastRun || null, status: st.status || null,
        requests: st.requests ?? null, ...cls,
      }
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'ru'))
}

export function renderUnit(root, task) {
  const serviceTpl = existsSync(join(root, 'infra', 'reglament', 'pr-behind.service'))
    ? readFileSync(join(root, 'infra', 'reglament', 'pr-behind.service'), 'utf8')
    : '[Unit]\nDescription=Reglament: {title}\nAfter=network-online.target docker.service\nWants=network-online.target\n\n[Service]\nType=oneshot\nExecStart=/bin/bash /srv/stratum/volume/infra/reglament/run.sh {id} \'{command}\'\nNice=10\nTimeoutStartSec=3600\n'
  const timerTpl = existsSync(join(root, 'infra', 'reglament', 'pr-behind.timer'))
    ? readFileSync(join(root, 'infra', 'reglament', 'pr-behind.timer'), 'utf8')
    : '[Unit]\nDescription=Timer: {title}\n\n[Timer]\nOnCalendar={calendar}\nRandomizedDelaySec=2m\nPersistent=true\nUnit={id}.service\n\n[Install]\nWantedBy=timers.target\n'
  const title = String(task.title || task.id)
  const id = String(task.id)
  const command = String(task.command || '')
  const calendar = toOnCalendar(task.schedule)
  const service = serviceTpl
    .replace(/^Description=.*$/m, `Description=Reglament: ${title}`)
    .replace(/^ExecStart=.*$/m, `ExecStart=/bin/bash /srv/stratum/volume/infra/reglament/run.sh ${id} '${command}'`)
  const timer = timerTpl
    .replace(/^Description=.*$/m, `Description=Timer: ${title}`)
    .replace(/^OnCalendar=.*$/m, `OnCalendar=${calendar}`)
    .replace(/^Unit=.*$/m, `Unit=${id}.service`)
  return { service, timer, onCalendar: calendar }
}

export function buildProposal(root, task, { home, tasks, dsh } = {}) {
  const all = tasks || readTasks(root)
  const schedules = dsh || readDshSchedules(home)
  const cls = classifyTask(task)
  const unit = `${task.id}.timer`
  const unitFile = existsSync(join(root, 'infra', 'reglament', `${task.id}.timer`))
  const registryUnit = (task.kind === 'host' && task.unit === unit) || all.some((t) => t.id !== task.id && t.unit === unit)
  const dshActive = Boolean(schedules.active?.some((s) => (task.sessionTitle && s.title === task.sessionTitle) || s.title === task.title))
  const blockedReason = !cls.mechanical ? 'не механика: команда/текст требует суждения ИИ' : unitFile ? 'таймер уже есть в infra/reglament' : registryUnit ? 'юнит уже есть в реестре' : dshActive ? 'активное DSH-расписание по этой задаче — сначала снять дубль' : task.unit ? 'у задачи уже есть юнит' : ''
  const canCreate = !blockedReason
  const runs = runsPerMonth(task.schedule)
  const rendered = cls.mechanical && !blockedReason ? renderUnit(root, task) : null
  return {
    taskId: task.id, title: task.title, command: task.command, mode: cls.mode, mechanical: cls.mechanical,
    unit: rendered ? unit : null, service: rendered ? `${task.id}.service` : null,
    serviceText: rendered?.service || null, timerText: rendered?.timer || null, onCalendar: rendered?.onCalendar || null,
    estimate: {
      runsPerMonth: runs,
      perRunTokens: WAKE_TOKENS,
      tokensPerMonth: runs * WAKE_TOKENS,
      usdPerMonth: Number((runs * WAKE_TOKENS * PRICES.input / 1e6).toFixed(4)),
      note: 'оценка: прогоны × стоимость пробуждения сессии DSH (8 550 токенов промпта, вход $0.30/M); не счёт',
    },
    risk: 'риск: дубль таймера/двойная отправка; ставить после ревью и проверки; откат — удалить юнит, вернуть строку реестра, systemctl daemon-reload',
    warning: 'PR создаётся черновиком: ветка .worktrees/reglament-<id>, юнит по шаблону infra/reglament; сначала проверьте команду, расписание и отсутствие дублей; авто-мерж не включается',
    duplicates: { unitFile, registryUnit, dshActive },
    canCreate, blockedReason,
  }
}

export function logFiles() {
  const host = existsSync('/var/log') ? readdirSync('/var/log').filter((f) => /^reglament-.*\.log$/.test(f)).map((f) => `/var/log/${f}`) : []
  return host
}

export function computeSavings(root, { now = Date.now(), days = 7 } = {}) {
  const since = new Date(now - days * 864e5).toISOString()
  const runsPath = join(root, 'inbox', 'reglament', 'runs.jsonl')
  const runs = existsSync(runsPath) ? parseRuns(readFileSync(runsPath, 'utf8'), since) : parseRuns('', since)
  const baseline = readJson(join(root, 'docs', 'tasks', 'savings-baseline.json'))
  const estimate = estimateSavings(runs, baseline || {})
  const mirrorDir = join(root, 'inbox', 'reglament', 'logs')
  let mirror = []
  try { mirror = readdirSync(mirrorDir).filter((f) => f.endsWith('.log')).map((f) => `inbox/reglament/logs/${f}`) } catch {}
  const logs = { host: logFiles(), mirror, total: logFiles().length + mirror.length, note: 'логи /var/log/reglament-*.log (хост) и зеркало inbox/reglament/logs/*.log' }
  const snapshot = readJson(join(root, 'var', 'reglament-savings.json'))
  const scheduled = snapshot && snapshot.schema === 'reglament-savings/1'
    ? snapshot.scheduled
    : { before: { sessions: 13, sharePct: 5.8, source: 'docs/decisions/0019-token-economy.md', at: '2026-12-12' }, after: null, note: 'нет снимка: node scripts/reglament-report.mjs --write' }
  return {
    days, windowSince: since, runs, estimate, logs, scheduled,
    baseline: baseline ? { takenAt: baseline.takenAt || null, windowDays: baseline.windowDays || null, avgPrompt: baseline.totals?.avgPrompt || null, newSessionPrompt: baseline.newSessionPrompt || WAKE_TOKENS, source: 'docs/tasks/savings-baseline.json' } : null,
    sources: ['inbox/reglament/runs.jsonl', 'docs/tasks/savings-baseline.json', 'var/reglament-savings.json (token-report --scheduled до/после)', '/var/log/reglament-*.log + inbox/reglament/logs'],
    note: 'оценка: не счёт; токены/деньги — по базовому замеру; до/после token-report --scheduled смешано с другими изменениями',
  }
}

export function readWatch(root) {
  const state = readJson(join(root, 'inbox', 'reglament', 'watch-state.json'))
  const histFile = join(root, 'inbox', 'reglament', 'watch-history.jsonl')
  const history = []
  if (existsSync(histFile)) {
    let text = ''
    try { text = readFileSync(histFile, 'utf8') } catch { text = '' }
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue
      let row
      try { row = JSON.parse(line) } catch { continue }
      if (!row || typeof row.ts !== 'string') continue
      history.push({
        ts: row.ts, anomalies: Number(row.anomalies) || 0,
        classes: row.classes && typeof row.classes === 'object' ? { A: Number(row.classes.A) || 0, B: Number(row.classes.B) || 0, C: Number(row.classes.C) || 0 } : { A: 0, B: 0, C: 0 },
        tasks: Array.isArray(row.tasks) ? row.tasks.slice(0, 10).map(String) : [],
        clerk: row.clerk ? { ok: Boolean(row.clerk.ok), model: row.clerk.model || null, tokens: row.clerk.tokens ?? null } : null,
        sent: Array.isArray(row.sent) ? row.sent.map(String) : [],
        dry: Boolean(row.dry),
      })
    }
  }
  return {
    present: Boolean(state) || history.length > 0,
    lastCheck: state?.lastCheck || null,
    seen: state?.seen && typeof state.seen === 'object' ? Object.keys(state.seen).length : 0,
    lastSnapshot: state?.lastSnapshot ? { total: Number(state.lastSnapshot.total) || 0, failed: Number(state.lastSnapshot.failed) || 0 } : null,
    history: history.slice(-10).reverse(),
    note: 'норма — тишина; история алертов лог-сторожа без сырых строк и секретов',
  }
}

export function loadReglament(root, { home = process.env.DSH_HOME || join(homedir(), '.dsh'), now = Date.now(), days = 7 } = {}) {
  const tasks = readTasks(root)
  const dsh = readDshSchedules(home)
  const proposals = []
  for (const task of tasks) {
    if (task.kind !== 'dsh') continue
    const proposal = buildProposal(root, task, { home, tasks, dsh })
    proposals.push(proposal)
    task.proposal = proposal
    task.runsPerMonth = runsPerMonth(task.schedule)
    task.wakeTokensPerMonth = task.runsPerMonth * WAKE_TOKENS
  }
  for (const task of tasks) {
    if (task.kind === 'host') {
      task.runsPerMonth = runsPerMonth(task.schedule)
      task.wakeTokensPerMonth = task.runsPerMonth * WAKE_TOKENS
    }
  }
  const duplicates = []
  for (const s of dsh.active || []) {
    for (const t of tasks) {
      if (t.kind === 'host' && (t.title === s.title || t.sessionTitle === s.title)) duplicates.push({ title: s.title, task: t.id, reason: 'DSH-расписание совпадает с host-таймером' })
    }
  }
  const host = tasks.filter((t) => t.kind === 'host')
  return {
    schema: SCHEMA, ok: true, generatedAt: new Date(now).toISOString(),
    tasks, counts: { tasks: tasks.length, host: host.length, dsh: tasks.filter((t) => t.kind === 'dsh').length, mechanical: tasks.filter((t) => t.mechanical).length, candidates: proposals.filter((p) => p.mechanical).length, dshActive: (dsh.active || []).length },
    timers: host.map((t) => ({ id: t.id, title: t.title, unit: t.unit, schedule: t.schedule, lastRun: t.lastRun, status: t.status })),
    dsh, proposals, duplicates,
    savings: computeSavings(root, { now, days }),
    watch: readWatch(root),
    note: 'только чтение; секреты и тексты промтов не отдаются; «оценка» честная',
  }
}
