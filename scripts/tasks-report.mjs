#!/usr/bin/env node
// tasks-report — реестр фоновых задач контура: что запускается, когда бежало
// и чем кончилось. Без ИИ: только чтение журналов и systemd-статуса.
//
//   node scripts/tasks-report.mjs            # таблица в терминал
//   node scripts/tasks-report.mjs --write    # + docs/tasks/status.json для портала
//   node scripts/tasks-report.mjs --json     # машиночитаемо
//
// Состав задач — docs/tasks/registry.json. Статусы systemd пишет хост-таймер
// (infra/tasks/tasks-status.sh) в docs/tasks/host-status.json; статусы задач
// DSH берутся из журналов сессий по теме.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const REGISTRY = path.join(ROOT, 'docs/tasks/registry.json')
const STATUS = path.join(ROOT, 'docs/tasks/status.json')
const HOST_STATUS = path.join(ROOT, 'docs/tasks/host-status.json')
const SESSIONS = path.join(process.env.DSH_HOME || path.join(homedir(), '.dsh'), 'sessions')

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const asJson = flag('json')
const write = flag('write')

const registry = JSON.parse(readFileSync(REGISTRY, 'utf8'))
const hostStatus = existsSync(HOST_STATUS) ? JSON.parse(readFileSync(HOST_STATUS, 'utf8')) : {}

/** Последняя сессия с такой темой: время конца и число запросов. */
function lastSessionByTitle() {
  const byTitle = new Map()
  let workspaces = []
  try {
    workspaces = readdirSync(SESSIONS)
  } catch {
    return byTitle
  }
  for (const workspace of workspaces) {
    const dir = path.join(SESSIONS, workspace)
    let entries = []
    try {
      if (!statSync(dir).isDirectory()) continue
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.startsWith('session-')) continue
      const file = path.join(dir, entry, 'session.v4.jsonl.zstd')
      if (!existsSync(file)) continue
      let text
      try {
        text = zstdDecompressSync(readFileSync(file)).toString('utf8')
      } catch {
        continue
      }
      let title = ''
      let end = 0
      let requests = 0
      for (const line of text.split('\n')) {
        if (!line) continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        const time = Number(event.time) || 0
        if (time > end) end = time
        if (event.type === 'session/title' && event.data?.title) title = event.data.title
        if (event.type === 'assistant/message' && event.data?.usage) requests += 1
      }
      if (!title || !end) continue
      const prev = byTitle.get(title)
      if (!prev || end > prev.end) byTitle.set(title, { end, requests })
    }
  }
  return byTitle
}

const sessions = lastSessionByTitle()

/** Тема сессии может иметь хвост («· 2026-12-06 10:00») — ищем по началу. */
function findSession(title) {
  let best = null
  for (const [key, value] of sessions) {
    if (key === title || key.startsWith(title)) {
      if (!best || value.end > best.end) best = value
    }
  }
  return best
}
const rows = registry.tasks.map((task) => {
  const row = {
    id: task.id,
    title: task.title,
    kind: task.kind,
    schedule: task.schedule,
    command: task.command,
    note: task.note || '',
    lastRun: null,
    status: 'unknown',
    requests: null,
  }
  if (task.kind === 'dsh') {
    const hit = findSession(task.sessionTitle)
    if (hit) {
      row.lastRun = new Date(hit.end).toISOString()
      row.status = 'ok'
      row.requests = hit.requests
    }
  } else if (task.kind === 'host') {
    const hit = hostStatus[task.unit]
    if (hit) {
      row.lastRun = hit.lastRun || null
      row.status = hit.status || 'unknown'
    }
  }
  return row
})

const out = {
  generatedAt: new Date().toISOString(),
  note: 'Сгенерировано scripts/tasks-report.mjs. Правьте registry.json, а не этот файл.',
  tasks: rows,
}

if (asJson) {
  console.log(JSON.stringify(out, null, 2))
} else {
  const icon = { ok: '✅', fail: '❌', unknown: '○' }
  const when = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16).replace('T', ' ') : '—')
  console.log(`Задач: ${rows.length}; с последним запуском: ${rows.filter((r) => r.lastRun).length}`)
  for (const r of rows) {
    const req = r.requests ? ` · ${r.requests} запр.` : ''
    console.log(`${icon[r.status] || '○'} ${r.id.padEnd(15)} ${r.schedule.padEnd(22)} ${when(r.lastRun)}${req}  ${r.title}`)
  }
  if (!hostStatus || Object.keys(hostStatus).length === 0) {
    console.log('\nsystemd-статусов нет: docs/tasks/host-status.json не создан (таймер на хосте ещё не стоит).')
  }
}

if (write) {
  writeFileSync(STATUS, JSON.stringify(out, null, 2) + '\n')
  console.log(`\nзаписано: ${path.relative(ROOT, STATUS)}`)
}
