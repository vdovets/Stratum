/**
 * «Саморазвитие» Spiral UI: поток идей от отбора до боевой вкладки.
 * Только локальные файлы и детерминированный разбор — без сети и без модели.
 * Каждый переход стадии возможен лишь по явной галке человека (POST из UI).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const STAGES = [
  {
    id: 'select',
    title: 'Отбор',
    why: 'Сначала отбираем мысль: откуда она, зачем нам и какая от неё польза.',
    gain: 'Идея попадает в работу только с понятной причиной и источником-первоисточником.',
  },
  {
    id: 'test',
    title: 'Испытание',
    why: 'Проверяем на деле с замером до и после: первый источник правды — результат.',
    gain: 'Видно, что приём реально работает у нас, а не только описан в статье.',
  },
  {
    id: 'deploy',
    title: 'Внедрение',
    why: 'Переносим проверенное в боевой контур скриптом, с откатом и записью в доки.',
    gain: 'Приём становится частью системы и переходит на боевую вкладку.',
  },
]

const STAGE_IDS = STAGES.map((s) => s.id)
const EMPTY_GATE = { done: false, at: '' }

export const TRUTH_SOURCES = [
  { id: 'docs', title: 'Официальная документация', domains: ['nodejs.org', 'developer.mozilla.org', 'docs.python.org', 'docs.docker.com', 'nginx.org', 'git-scm.com', 'www.w3.org', 'w3.org'] },
  { id: 'rfc', title: 'RFC и стандарты', domains: ['rfc-editor.org', 'www.rfc-editor.org'] },
  { id: 'source', title: 'Первоисточник кода', domains: ['github.com', 'gitlab.com', 'kernel.org', 'www.kernel.org'] },
  { id: 'research', title: 'Научная публикация', domains: ['arxiv.org', 'dl.acm.org', 'ieeexplore.ieee.org'] },
]

/** Оценка источника: сверяем домен с известными первоисточниками (без сети). */
export function sourceKind(url) {
  const raw = String(url || '').trim()
  if (!raw) return { kind: 'без источника', rank: 'warn', domain: '' }
  let host = ''
  try { host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '') } catch { return { kind: 'проверить вручную', rank: 'warn', domain: '' } }
  for (const row of TRUTH_SOURCES) {
    if (row.domains.some((d) => host === d.replace(/^www\./, '') || host.endsWith('.' + d.replace(/^www\./, '')))) {
      return { kind: row.title, rank: 'ok', domain: host }
    }
  }
  return { kind: 'проверить вручную', rank: 'warn', domain: host }
}

function text(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null
  const url = text(raw.url, 500)
  const gates = {}
  for (const id of STAGE_IDS) {
    const g = raw.gates && raw.gates[id]
    gates[id] = { done: Boolean(g && g.done), at: g && typeof g.at === 'string' ? g.at : '' }
  }
  const src = sourceKind(url)
  return {
    id: raw.id,
    title: text(raw.title, 160) || 'без названия',
    url,
    sourceKind: src.kind,
    why: text(raw.why, 500),
    gain: text(raw.gain, 500),
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : '',
    addedBy: typeof raw.addedBy === 'string' ? raw.addedBy : 'человек',
    gates,
  }
}

export function storePath(root) {
  return join(root, 'var', 'spiral', 'selfdev.json')
}

export function readSelfdev(root) {
  try {
    const raw = JSON.parse(readFileSync(storePath(root), 'utf8'))
    const items = Array.isArray(raw.items) ? raw.items.map(cleanItem).filter(Boolean) : []
    return { version: 1, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '', items }
  } catch {
    return { version: 1, updatedAt: '', items: [] }
  }
}

function writeSelfdev(root, store) {
  const path = storePath(root)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(store, null, 2) + '\n')
  return store
}

/** Первая непроставленная галка; все прежние обязательны. */
export function nextStage(item) {
  for (const id of STAGE_IDS) {
    if (!item.gates[id].done) return id
  }
  return ''
}

export function addCandidate(root, input, now = new Date()) {
  const title = text(input && input.title, 160)
  if (!title) throw new Error('bad-title')
  const url = text(input && input.url, 500)
  if (url && !/^https?:\/\//i.test(url)) throw new Error('bad-url')
  const store = readSelfdev(root)
  if (store.items.some((i) => i.title.toLowerCase() === title.toLowerCase() && i.url === url)) throw new Error('duplicate')
  const item = {
    id: 'sd-' + now.getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    title,
    url,
    sourceKind: sourceKind(url).kind,
    why: text(input && input.why, 500),
    gain: text(input && input.gain, 500),
    addedAt: now.toISOString(),
    addedBy: 'человек',
    gates: { select: { ...EMPTY_GATE }, test: { ...EMPTY_GATE }, deploy: { ...EMPTY_GATE } },
  }
  store.items.unshift(item)
  store.updatedAt = now.toISOString()
  writeSelfdev(root, store)
  return item
}

export function setGate(root, input, now = new Date()) {
  const id = String((input && input.id) || '')
  const stage = String((input && input.stage) || '')
  if (!STAGE_IDS.includes(stage)) throw new Error('bad-stage')
  if (typeof (input && input.checked) !== 'boolean') throw new Error('bad-checked')
  const store = readSelfdev(root)
  const item = store.items.find((row) => row.id === id)
  if (!item) throw new Error('not-found')
  if (input.checked) {
    const idx = STAGE_IDS.indexOf(stage)
    for (let i = 0; i < idx; i += 1) {
      if (!item.gates[STAGE_IDS[i]].done) throw new Error('previous-stage-not-checked')
    }
  }
  item.gates[stage] = { done: input.checked, at: input.checked ? now.toISOString() : '' }
  // откат прежней галки автоматически снимает следующие — без пропусков этапов
  if (!input.checked) {
    for (let i = STAGE_IDS.indexOf(stage) + 1; i < STAGE_IDS.length; i += 1) {
      item.gates[STAGE_IDS[i]] = { ...EMPTY_GATE }
    }
  }
  store.updatedAt = now.toISOString()
  writeSelfdev(root, store)
  return item
}

function readJsonFile(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function openDebts(root) {
  try {
    return readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
      .split('\n').filter((l) => /^\s*-\s*\[ \]/.test(l))
      .map((l) => text(l.replace(/^\s*-\s*\[ \]\s*/, ''), 180))
      .filter(Boolean)
  } catch { return [] }
}

/** Детерминированный разбор работы с чатами: события, заметки, долги. 0 ИИ. */
export function selfdevAnalysis(root, now = Date.now(), { days = 7 } = {}) {
  const since = now - days * 864e5
  const events = []
  try {
    const raw = readFileSync(join(root, 'var', 'spiral', 'events.jsonl'), 'utf8')
    for (const line of raw.trim().split('\n')) {
      if (!line) continue
      try {
        const row = JSON.parse(line)
        const ts = Date.parse(row.ts)
        if (Number.isFinite(ts) && ts >= since && typeof row.type === 'string') events.push(row)
      } catch { /* битая строка не ломает разбор */ }
    }
  } catch { /* журнала ещё нет */ }
  const byType = new Map()
  const sessions = new Set()
  for (const row of events) {
    const type = row.type
    const cur = byType.get(type) || { type, count: 0, module: '' }
    cur.count += 1
    if (!cur.module && row.module) cur.module = String(row.module)
    byType.set(type, cur)
    if (row.session) sessions.add(String(row.session))
  }
  const topTypes = [...byType.values()].sort((a, b) => b.count - a.count).slice(0, 6)
  const debts = openDebts(root)
  const notes = []
  try {
    const dir = join(root, '.cache', 'session-notes')
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).slice(0, 30)) {
      const row = readJsonFile(join(dir, name))
      if (row && row.text) notes.push({ topic: text(row.topic, 80), text: text(row.text, 160) })
    }
  } catch { /* заметок нет */ }

  const suggestions = []
  for (const row of topTypes) {
    if (row.count < 3) continue
    suggestions.push({
      id: 'events:' + row.type,
      title: `Автоматизировать «${row.type}»`,
      why: `Событие «${row.type}» встречается ${row.count} раз за ${days} дн. (модуль ${row.module || '—'}). Повторяющийся шаг — кандидат в скрипт или таймер.`,
      gain: 'Реже ручные проверки, меньше одинаковых действий и шума в интерфейсе.',
      evidence: `var/spiral/events.jsonl · ×${row.count}`,
      source: 'события',
    })
  }
  debts.slice(0, 6).forEach((debt, index) => {
    suggestions.push({
      id: 'debt:' + index,
      title: debt,
      why: 'Открытый долг из inbox/duty/ledger.md — задача, которую уже признали нужной.',
      gain: 'Закрыть долг и убрать повторное напоминание о нём.',
      evidence: 'inbox/duty/ledger.md',
      source: 'долги',
    })
  })
  for (const note of notes.slice(0, 3)) {
    suggestions.push({
      id: 'note:' + note.topic + ':' + note.text.slice(0, 12),
      title: note.topic ? `Заметка: ${note.topic}` : 'Заметка сессии',
      why: note.text,
      gain: 'Превратить живую заметку сессии в проверяемое улучшение.',
      evidence: '.cache/session-notes',
      source: 'заметки',
    })
  }
  return {
    days,
    events: { total: events.length, sessions: sessions.size, topTypes },
    debts: debts.slice(0, 10),
    notes: notes.slice(0, 5),
    suggestions: suggestions.slice(0, 12),
    at: new Date(now).toISOString(),
  }
}

export function selfdevSnapshot(root, now = Date.now()) {
  const store = readSelfdev(root)
  return {
    ...store,
    stages: STAGES,
    truthSources: TRUTH_SOURCES.map((row) => row.title),
    live: store.items.filter((i) => i.gates.deploy.done),
    analysis: selfdevAnalysis(root, now),
  }
}
