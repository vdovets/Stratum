/**
 * Блок-схема Spiral UI: иерархия модулей, версии/хеш/дата, здоровье и доля
 * операций без ИИ. Только чтение локальных файлов; без сети и без модели.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const DOMAIN = 'spiral.stratum.is'
const SLOGAN = 'Математика внутри · Mathematics Inside'

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function gitDir(root) {
  const dot = join(root, '.git')
  try {
    const st = statSync(dot)
    if (st.isDirectory()) return dot
    const line = readFileSync(dot, 'utf8').split('\n')[0]
    const m = line.match(/^gitdir:\s*(.+)$/)
    if (!m) return dot
    return m[1].startsWith('/') ? m[1] : join(root, m[1])
  } catch { return dot }
}

/** Текущий коммит и дата снимка из файлов git — без запуска процессов. */
export function gitStamp(root) {
  const dir = gitDir(root)
  let hash = ''
  let date = ''
  try {
    const head = readFileSync(join(dir, 'HEAD'), 'utf8').trim()
    if (head.startsWith('ref:')) {
      const ref = head.slice(4).trim()
      try { hash = readFileSync(join(dir, ref), 'utf8').trim() } catch {
        try { hash = readFileSync(join(dir, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(' ' + ref))?.split(' ')[0] || '' } catch { hash = '' }
      }
    } else hash = head
    const log = readFileSync(join(dir, 'logs', 'HEAD'), 'utf8').trim().split('\n').pop() || ''
    const m = log.match(/^([0-9a-f]{40}) [0-9a-f]{40} [^\t]*\t*/)
    if (m) hash = hash || m[1]
    const ts = log.match(/\s([0-9]{9,}) ([+-][0-9]{4})\t/)
    if (ts) date = new Date(Number(ts[1]) * 1000).toISOString()
  } catch { /* git может отсутствовать */ }
  return { hash, short: hash ? hash.slice(0, 8) : '', date }
}

function countEventsSince(path, since, labels) {
  let n = 0
  try {
    const raw = readFileSync(path, 'utf8')
    for (const line of raw.split('\n')) {
      if (!line) continue
      const ts = Date.parse((line.match(/"ts":"([^"]+)"/) || line.match(/^(\S+)\t/))?.[1] || '')
      if (Number.isFinite(ts) && ts >= since) n += 1
    }
  } catch { /* журнала нет */ }
  return n
}

function walkSessionLogs(dir, since, out, depth = 0) {
  if (depth > 5) return
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) {
    if (out.length >= 400) return
    const p = join(dir, e.name)
    if (e.isDirectory()) walkSessionLogs(p, since, out, depth + 1)
    else if (/\.jsonl\.zstd$/.test(e.name)) {
      try { if (statSync(p).mtimeMs >= since) out.push(p) } catch { /* пропуск */ }
    }
  }
}

function aiRequestsSince(sessionsDir, since, fallbackDir) {
  if (!sessionsDir) return { aiRequests: null, sessionsScanned: 0, reason: 'журналы сессий не найдены' }
  const files = []
  walkSessionLogs(sessionsDir, since, files)
  const dirs = fallbackDir && fallbackDir !== sessionsDir ? (() => { const more = []; walkSessionLogs(fallbackDir, since, more); return more })() : []
  const all = [...new Set([...files, ...dirs])]
  if (!all.length) {
    return { aiRequests: existsSync(sessionsDir) ? 0 : null, sessionsScanned: 0, reason: existsSync(sessionsDir) ? '' : 'каталог журналов сессий недоступен' }
  }
  let requests = 0
  let scanned = 0
  for (const file of all) {
    try {
      const text = zstdDecompressSync(readFileSync(file)).toString('utf8')
      const matches = text.match(/"type":"request\/header"/g)
      requests += matches ? matches.length : 0
      scanned += 1
    } catch { /* повреждённый журнал пропускаем, знаменатель не врём */ }
  }
  return { aiRequests: requests, sessionsScanned: scanned, reason: '' }
}

/** Доля операций без ИИ: локальные операции против запросов к модели за N дней. */
export function mathShare(root, now = Date.now(), { days = 7, sessionsDir } = {}) {
  const since = now - days * 864e5
  const ops = countEventsSince(join(root, 'var', 'ops-journal.log'), since)
  const events = countEventsSince(join(root, 'var', 'spiral', 'events.jsonl'), since)
  const localOps = ops + events
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const home = process.env.DSH_SESSIONS_DIR || join(dshHome, 'sessions')
  const fallback = join(homedir(), '.dsh', 'sessions')
  const ai = aiRequestsSince(sessionsDir || home, since, sessionsDir ? null : fallback)
  const total = localOps + (ai.aiRequests || 0)
  const percent = ai.aiRequests != null && total > 0 ? Math.round((localOps / total) * 1000) / 10 : null
  return {
    days,
    percent,
    localOps,
    opsJournal: ops,
    events,
    aiRequests: ai.aiRequests,
    sessionsScanned: ai.sessionsScanned,
    reason: ai.reason,
    formula: 'localOps / (localOps + aiRequests) × 100',
    explain: 'localOps — записи var/ops-journal.log плюс события var/spiral/events.jsonl за период; aiRequests — события request/header в журналах сессий DSH за тот же период. Нет данных — нет процента, а не ноль.',
    at: new Date(now).toISOString(),
  }
}

function sessionMetrics(sessionsDir, since, fallbackDir) {
  const files = []
  walkSessionLogs(sessionsDir, since, files)
  if (fallbackDir && fallbackDir !== sessionsDir) {
    const more = []
    walkSessionLogs(fallbackDir, since, more)
    for (const f of more) if (!files.includes(f)) files.push(f)
  }
  let requests = 0
  let schemaTokens = null
  let newestHeader = -1
  let scanned = 0
  for (const file of files) {
    try {
      const text = zstdDecompressSync(readFileSync(file)).toString('utf8')
      scanned += 1
      for (const line of text.split('\n')) {
        if (!line) continue
        let ev
        try { ev = JSON.parse(line) } catch { continue }
        const t = Number(ev.time) || 0
        if (ev.type === 'request/header' && ev.data?.header?.tools && t >= newestHeader) {
          newestHeader = t
          schemaTokens = Math.round(JSON.stringify(ev.data.header.tools).length / 4)
        }
        if (ev.type === 'assistant/message' && ev.data?.usage && (!since || t >= since)) requests += 1
      }
    } catch { /* повреждённый журнал пропускаем */ }
  }
  return { requests, schemaTokens, scanned, files: files.length }
}

/** Сэкономленные токены схемы: текущая схема из журнала против базовой 62.7k из docs/decisions/0019. */
export function economySnapshot(root, now = Date.now(), { days = 7, sessionsDir, baselineSchema = 62700 } = {}) {
  const since = now - days * 864e5
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const dir = sessionsDir || process.env.DSH_SESSIONS_DIR || join(dshHome, 'sessions')
  const fallback = sessionsDir ? null : join(homedir(), '.dsh', 'sessions')
  const m = sessionMetrics(dir, since, fallback)
  const perRequest = m.schemaTokens == null ? null : Math.max(0, baselineSchema - m.schemaTokens)
  return {
    days,
    requests: m.requests,
    sessionsScanned: m.scanned,
    schemaTokens: m.schemaTokens,
    baselineSchema,
    savedPerRequest: perRequest,
    savedTokens: perRequest == null ? null : perRequest * m.requests,
    formula: 'max(0, 62700 − schemaTokens) × requests за период',
    note: 'schemaTokens — оценка JSON-схемы инструментов из последней шапки запроса (4 символа ≈ 1 токен); requests — запросы с usage из журналов сессий за период; базовая схема 62.7k — замер docs/decisions/0019-token-economy.md.',
    at: new Date(now).toISOString(),
  }
}

/** Автоверка здоровья модулей по реальным файлам (без модели). */
export function healthCheck(root, plugins = []) {
  const checks = []
  const add = (id, label, ok, detail) => checks.push({ id, label, ok: Boolean(ok), detail })
  const home = readJson(join(root, 'infra', 'spiral-home', 'package.json'))
  add('home-manifest', 'Манифест Spiral UI', Boolean(home && home.name === '@stratum/spiral-home'), home ? String(home.version || '') : 'нет package.json')
  add('home-files', 'Файлы клиента и хоста', existsSync(join(root, 'infra', 'spiral-home', 'index.js')) && existsSync(join(root, 'infra', 'spiral-home', 'client.js')), 'index.js + client.js')
  const review = readJson(join(root, 'docs', 'portal', 'code-review.json'))
  const modules = review && Array.isArray(review.modules) ? review.modules : []
  add('plugin-registry', 'Реестр плагинов', modules.length > 0, `${modules.length} записей`)
  let parsed = 0
  for (const row of plugins) {
    const pkg = readJson(join(root, String(row.path || ''), 'package.json'))
    if (pkg && pkg.name) parsed += 1
  }
  add('plugin-manifests', 'Манифесты плагинов', plugins.length > 0 && parsed === plugins.length, `${parsed}/${plugins.length} читаются`)
  const scripts = readJson(join(root, 'docs', 'scripts', 'registry.json'))
  add('scripts-registry', 'Каталог скриптов', Boolean(scripts && Array.isArray(scripts.scripts)), scripts ? `${scripts.scripts.length} скриптов` : 'нет docs/scripts/registry.json')
  const plan = readJson(join(root, 'docs', 'program', 'plan.json'))
  add('plan', 'План проекта', Boolean(plan), plan ? `этап ${plan.current || '—'}` : 'нет plan.json')
  const portal = readJson(join(root, 'docs', 'portal', 'registry.json'))
  const pages = portal && Array.isArray(portal.pages) ? portal.pages : []
  add('portal-registry', 'Реестр портала', pages.length > 0, `${pages.length} страниц`)
  const memory = readJson(join(root, 'var', 'state', 'memory.json'))
  add('memory-state', 'Состояние памяти', Boolean(memory), memory ? 'есть снимок' : 'снимок ещё не снят')
  const passed = checks.filter((c) => c.ok).length
  return { ok: passed === checks.length, passed, total: checks.length, checks, at: new Date().toISOString() }
}

function readOneGate(root) {
  const raw = readJson(join(root, 'var', 'one-gate-last.json'))
  if (!raw || !raw.result) return null
  const r = raw.result
  return {
    at: String(raw.at || ''),
    ok: Boolean(r.ok),
    passed: Number(r.passed) || 0,
    total: Number(r.total) || 0,
    wallMs: Number(r.wallMs) || 0,
  }
}

function readDshVersion() {
  const candidates = [
    process.env.DSH_ROOT && join(process.env.DSH_ROOT, 'package.json'),
    '/usr/local/lib/node_modules/@deepseek-ai/dsh/package.json',
  ].filter(Boolean)
  for (const p of candidates) {
    const pkg = readJson(p)
    if (pkg && pkg.name) return { name: pkg.name, version: String(pkg.version || '') }
  }
  return null
}

function scriptGroups(root) {
  const reg = readJson(join(root, 'docs', 'scripts', 'registry.json'))
  if (!reg || !Array.isArray(reg.scripts)) return { total: 0, groups: [], switches: 0 }
  const map = new Map()
  for (const s of reg.scripts) {
    const g = String(s.group || 'скрипт')
    map.set(g, (map.get(g) || 0) + 1)
  }
  return {
    total: reg.scripts.length,
    groups: [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
    switches: Array.isArray(reg.switches) ? reg.switches.length : 0,
  }
}

function portalGroups(root) {
  const reg = readJson(join(root, 'docs', 'portal', 'registry.json'))
  const pages = reg && Array.isArray(reg.pages) ? reg.pages : []
  const map = new Map()
  for (const p of pages) {
    const g = String(p.group || 'Портал')
    const cur = map.get(g) || []
    cur.push({ slug: String(p.slug || ''), title: String(p.title || p.slug || '') })
    map.set(g, cur)
  }
  return { total: pages.length, groups: [...map.entries()].map(([name, items]) => ({ name, items })) }
}

export function schemeSnapshot(root, now = Date.now(), { plugins = [], version = '', sessionsDir } = {}) {
  const scripts = scriptGroups(root)
  const portal = portalGroups(root)
  const siteVersion = (() => { try { return readFileSync(join(root, 'infra', 'spiral-site', 'VERSION'), 'utf8').trim() } catch { return '' } })()
  const dsh = readDshVersion()
  const health = healthCheck(root, plugins)
  const stamp = gitStamp(root)
  const math = mathShare(root, now, { sessionsDir })
  const tabs = [
    'Обзор', 'Заявки', 'Заметки', 'События', 'Портал', 'Саморазвитие', 'Обновления',
    'Блок-схема', 'Скрипты', 'Живая схема', 'Память', 'Плагины', 'Финансы',
    'Экономия', 'Проверки', 'Переход', 'Твики', 'Журнал изменений',
  ]
  const schemeRoot = {
    id: 'dsh',
    title: 'DeepSeek Harness (DSH)',
    meta: dsh ? `${dsh.name} ${dsh.version}` : 'руки и модель',
    note: 'Самая большая внешняя рамка проекта — DSH: здесь живёт модель DeepSeek, инструменты и весь контур. Логотип DeepSeek остаётся на месте.',
    children: [
      {
        id: 'dsh-model',
        title: 'Модель DeepSeek',
        meta: 'суждение · диалог',
        children: [
          { id: 'model-session', title: 'Сессия', meta: 'ввод → ответ' },
          { id: 'model-tokens', title: 'Токены', meta: 'контекст · кэш · экономия' },
        ],
      },
      {
        id: 'dsh-agent',
        title: 'Агент и инструменты',
        meta: 'руки DSH',
        children: [
          { id: 'tools-core', title: 'Файлы · команды · поиск', meta: 'детерминированные инструменты' },
          {
            id: 'tools-scripts',
            title: 'Скрипты · 0 ИИ',
            meta: `${scripts.total} файлов · ${scripts.switches} выключателей`,
            children: scripts.groups.map((g) => ({ id: 'scripts:' + g.name, title: g.name, meta: `${g.count}` })),
          },
        ],
      },
      {
        id: 'spiral-ui',
        title: 'Spiral UI',
        meta: version ? `v${version}` : '',
        note: 'Дом проекта внутри DSH: одна панель и вкладки.',
        children: [
          { id: 'ui-tabs', title: 'Вкладки дома', meta: `${tabs.length}`, children: tabs.map((t, i) => ({ id: 'tab:' + i, title: t, meta: '' })) },
          {
            id: 'ui-selfdev',
            title: 'Саморазвитие',
            meta: 'человеческая галка на каждом шаге',
            children: [
              { id: 'sd-select', title: 'Отбор', meta: 'зачем и что даст' },
              { id: 'sd-test', title: 'Испытание', meta: 'замер до/после' },
              { id: 'sd-deploy', title: 'Внедрение', meta: 'боевая вкладка' },
            ],
          },
          {
            id: 'ui-updates',
            title: 'Обновления DSH',
            meta: 'подготовка системы',
            children: [
              { id: 'upd-news', title: 'Что нового и планы', meta: 'npm-реестр' },
              { id: 'upd-prepare', title: 'Подготовить систему', meta: 'проверки готовности' },
              { id: 'upd-apply', title: 'Обновить DSH', meta: 'активна после зелёной подготовки' },
            ],
          },
          {
            id: 'ui-plugins',
            title: 'Плагины',
            meta: `${plugins.length}`,
            children: plugins.slice(0, 40).map((row) => ({ id: 'plugin:' + row.id, title: row.name, meta: [row.version, row.group].filter(Boolean).join(' · ') })),
          },
          {
            id: 'ui-checks',
            title: 'Проверки и стражи',
            meta: '0 ИИ',
            children: [
              { id: 'checks-gate', title: 'Проверка системы', meta: 'один вызов' },
              { id: 'checks-noai', title: 'Красное окно', meta: 'можно ли без ИИ' },
              { id: 'checks-agents', title: 'Только AGENTS', meta: 'правила и диета' },
              { id: 'checks-health', title: 'Здоровье модулей', meta: 'автопроверка' },
            ],
          },
          {
            id: 'ui-memory',
            title: 'Память',
            meta: 'слои памяти',
            children: [
              { id: 'mem-semantic', title: 'Смысловой индекс', meta: 'bge-m3' },
              { id: 'mem-map', title: 'Карта знаний', meta: 'документы' },
              { id: 'mem-recall', title: 'История сессий', meta: 'recall' },
              { id: 'mem-fts', title: 'Лёгкая память', meta: 'FTS5/BM25' },
            ],
          },
          {
            id: 'ui-economy',
            title: 'Экономия и финансы',
            meta: 'токены',
            children: [
              { id: 'eco-tweaks', title: 'Галки экономии', meta: 'компакция · прунер' },
              { id: 'eco-ai', title: 'ИИ-разгрузка', meta: 'локальная мини-ИИ' },
              { id: 'eco-finance', title: 'Финансы', meta: 'бюджет · балансы' },
            ],
          },
        ],
      },
      {
        id: 'portal',
        title: 'Портал core.offlinenet.io',
        meta: `${portal.total} страниц`,
        children: portal.groups.map((g) => ({ id: 'portal:' + g.name, title: g.name, meta: g.items.slice(0, 8).map((x) => x.title).join(', ') + (g.items.length > 8 ? ` +${g.items.length - 8}` : '') })),
      },
      {
        id: 'site',
        title: 'Сайт spiral.stratum.is',
        meta: siteVersion ? `v${siteVersion}` : '',
        note: 'Фраза под логотипом — «Математика внутри».',
        children: [{ id: 'site-slogan', title: SLOGAN, meta: DOMAIN }],
      },
    ],
  }
  const flows = [
    'Сессия → DSH (модель DeepSeek) → Spiral UI → плагины и скрипты → проверки → портал',
    'Саморазвитие: отбор → испытание → внедрение → боевая вкладка (галка человека на каждом этапе)',
    'Обновления DSH: новости npm → подготовка → зелёные проверки → кнопка «Обновить DSH»',
    'Эта башня — карта проекта: по ней можно прогнать любой блок и увидеть, что куда идёт',
  ]

  return {
    ok: true,
    generatedAt: new Date(now).toISOString(),
    version,
    site: { domain: DOMAIN, slogan: SLOGAN, version: siteVersion },
    dsh: dsh || { name: 'DeepSeek Harness (DSH)', version: '' },
    stamp,
    root: schemeRoot,
    flows,
    health,
    oneGate: readOneGate(root),
    mathShare: math,
  }
}
