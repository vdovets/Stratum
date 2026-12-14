#!/usr/bin/env node
// norma — «Норма»: сканер корпуса правил. Этап N0: только чтение.
//
// Зачем: корпус правил растёт быстрее, чем его ревизуют; мёртвые ссылки и
// правила без срока пересмотра копятся молча. Сканер находит то, что
// доказуемо не сходится, и ничего не удаляет.
//
//   node scripts/norma.mjs            # прогон, запись var/norma, сводка
//   node scripts/norma.mjs --json     # машиночитаемо
//   node scripts/norma.mjs --check    # код 1, если есть находка P1
//   node scripts/norma.mjs package --limit 10   # черновик правок (ничего не меняет)
//   node scripts/norma.mjs package --live        # только живой корпус: без backlog/истории/сессий
//   (--per-file N — не больше N находок из одного файла, по умолчанию 2)
//   node scripts/norma.mjs list       # перечитать последний прогон
//
// Контракт: docs/norma/contract.md. Тест: scripts/norma.test.mjs.
//
// Рецизия (N3): `cut --package <id> [--apply]` — срез по «да» владельца
// (без --apply только план), `restore --batch <id>` — откат из restored_from.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { emit } from './lib/spiral-events.mjs'
import { buildPackage, printPackage, writePackage } from './lib/norma-package.mjs'
import { buildCutPlan, cutBatchId, findCutRow, printCut, restorePlan, restoreFromChanges, writeCutLedger } from './lib/norma-cut.mjs'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = join(HERE, '..')
export const SCHEMA_VERSION = 1
export const REVIEW_TTL_DAYS = 90
export const RUNTIME_DIR = join(ROOT, 'var', 'norma')
export const FINDINGS_FILE = join(RUNTIME_DIR, 'findings.jsonl')
export const LAST_RUN_FILE = join(RUNTIME_DIR, 'last-run.json')

// Верхние каталоги, ссылки на которые проверяем. `var/` — рантайм, его может не быть.
const TOP = new Set(['docs', 'scripts', 'infra', 'projects', '.agents', 'ops', 'journal', '.github'])
// Сгенерированное и служебное: не источник истины, ссылки сюда не проверяем.
const SKIP_PREFIX = ['docs/portal/html/', 'var/', 'node_modules/', 'dist/', '.cache/', '.agents/worktrees/']
// Шаблоны: `<месяц>`, `YYYY-MM-DD`, `…` — это не ссылки.
const PLACEHOLDER = /[<>{}*$…|?]|YYYY|\bNN\b|\bMM\b|\bDD\b/
const SEVERITY_ORDER = { P1: 0, P2: 1, P3: 2 }
// Записи сессий, истории и отчётов — свидетельства прошлого, а не живые указатели.
const HISTORICAL = ['docs/sessions/', 'docs/history/', 'docs/reports/']

/** Чем важнее файл для работы сейчас, тем выше находка. */
export function severityOf(file) {
  if (file === 'AGENTS.md') return 'P1'
  if (HISTORICAL.some((prefix) => file.startsWith(prefix))) return 'P3'
  return 'P2'
}
/** Стабильный id: строки съезжают — id нет. */
export function findingId(kind, file, key) {
  return 'CL-' + createHash('sha256').update(`${kind}|${file}|${key}`, 'utf8').digest('hex').slice(0, 8)
}

/** Нормализовать ссылку: якорь, ./ и хвостовая пунктуация не часть пути. */
export function normalizeRef(raw) {
  if (typeof raw !== 'string') return null
  let s = raw.trim()
  if (!s) return null
  s = s.replace(/^[(\[]+/, '')
  s = s.split('#')[0]
  s = s.replace(/^\.\//, '')
  s = s.replace(/[.,;:!?)\]]+$/, '')
  s = s.replace(/:[\d,\-–]+$/, '')
  if (!s || s.startsWith('/') || /^[a-z]+:/i.test(s)) return null
  return s
}

/** Стоит ли проверять ссылку на диске. */
export function isCheckable(key) {
  if (!key || /\s/.test(key) || !key.includes('/')) return false
  const top = key.split('/')[0]
  if (!TOP.has(top)) return false
  if (PLACEHOLDER.test(key)) return false
  // Файл — с расширением; каталог — с косой чертой. Иначе это имя ветки, а не путь.
  if (!/\/[^/]*\.[A-Za-z0-9]+$/.test(key) && !key.endsWith('/')) return false
  return !SKIP_PREFIX.some((prefix) => key.startsWith(prefix))
}

function lineAt(text, index) {
  let line = 1
  for (let i = 0; i < index && i < text.length; i += 1) if (text.charCodeAt(i) === 10) line += 1
  return line
}

/** Ссылки в markdown: `[текст](docs/x.md)`, `[текст](docs/x.md#L10)`. */
export function parseMarkdownLinks(text) {
  const out = []
  const re = /\[[^\]]*\]\(([^)\s]+)\)/g
  let m
  while ((m = re.exec(text)) !== null) {
    const key = normalizeRef(m[1])
    if (isCheckable(key)) out.push({ line: lineAt(text, m.index), ref: m[1], key })
  }
  return out
}

/** Пути в обратных кавычках: `scripts/foo.mjs`, `docs/norma/contract.md`. */
export function parsePathRefs(text) {
  const out = []
  const re = /`([^`\n]+)`/g
  let m
  while ((m = re.exec(text)) !== null) {
    const key = normalizeRef(m[1])
    if (isCheckable(key)) out.push({ line: lineAt(text, m.index), ref: m[1], key })
  }
  return out
}

/** Разделы `## …` документа — единица учёта срока пересмотра. */
export function sectionsOf(text) {
  const out = []
  let current = null
  text.split('\n').forEach((line, i) => {
    const m = /^##\s+(.+)$/.exec(line)
    if (m) {
      if (current) out.push(current)
      current = { title: m[1].trim(), line: i + 1, body: [] }
    } else if (current) current.body.push(line)
  })
  if (current) out.push(current)
  return out
}

export function daysBetween(fromISO, today) {
  const from = Date.parse(`${fromISO}T00:00:00Z`)
  if (Number.isNaN(from)) return null
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  return Math.floor((now - from) / 86_400_000)
}

/** Находки по срокам пересмотра разделов. */
export function reviewFindings(file, text, { today = new Date(), ttl = REVIEW_TTL_DAYS } = {}) {
  const out = []
  for (const section of sectionsOf(text)) {
    const dates = (section.title + '\n' + section.body.join('\n')).match(/\d{4}-\d{2}-\d{2}/g) || []
    const key = `section:${section.title}`
    if (dates.length === 0) {
      out.push({
        id: findingId('no-review', file, key),
        kind: 'no-review',
        severity: 'P3',
        object: { file, line: section.line },
        ref: section.title,
        key,
        evidence: 'у раздела нет ни одной даты — срок пересмотра не назначен',
        norm: 'freshness',
        found_by: 'review',
      })
      continue
    }
    const last = dates.sort().at(-1)
    const age = daysBetween(last, today)
    if (age !== null && age > ttl) {
      out.push({
        id: findingId('expired', file, key),
        kind: 'expired',
        severity: 'P2',
        object: { file, line: section.line },
        ref: section.title,
        key,
        evidence: `раздел не пересматривался ${age} дней (последняя дата ${last})`,
        norm: 'freshness',
        found_by: 'review',
      })
    }
  }
  return out
}

function walkMarkdown(dir, acc = []) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return acc
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'html') continue
      walkMarkdown(full, acc)
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      acc.push(full)
    }
  }
  return acc
}

/** Обход корпуса и сбор находок. Чистая функция: файловая система — параметр. */
export function scanCorpus({
  sources,
  root = ROOT,
  fileExists = existsSync,
  resolveIgnored = () => [],
  today = new Date(),
  ttl = REVIEW_TTL_DAYS,
} = {}) {
  const files = sources || [
    join(root, 'AGENTS.md'),
    ...walkMarkdown(join(root, 'docs')),
    ...walkMarkdown(join(root, '.agents', 'skills')),
  ]
  const collected = []
  const seen = new Set()
  let agentsText = null
  const stats = { files: 0, refs: 0, sections: 0, ignored: 0 }
  for (const full of files) {
    let text
    try {
      text = readFileSync(full, 'utf8')
    } catch {
      continue
    }
    const rel = full.startsWith(root + '/') ? full.slice(root.length + 1) : full
    stats.files += 1
    if (rel === 'AGENTS.md') {
      agentsText = text
      stats.sections += sectionsOf(text).length
    }
    for (const ref of [...parseMarkdownLinks(text), ...parsePathRefs(text)]) {
      const dedupe = `${rel}|${ref.key}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      collected.push({ file: rel, line: ref.line, ref: ref.ref, key: ref.key })
    }
  }
  stats.refs = collected.length
  const byId = new Map()
  const live = new Set()
  const missing = new Set()
  for (const ref of collected) {
    if (fileExists(join(root, ref.key))) live.add(ref.key)
    else missing.add(ref.key)
  }
  // Один батч вместо вызова на каждую ссылку: медленно только git check-ignore.
  const ignored = new Set(missing.size ? resolveIgnored([...missing]) : [])
  for (const ref of collected) {
    if (live.has(ref.key)) continue
    // Игнорируемый git путь (ops/ssh, journal/dist) — не объект корпуса.
    if (ignored.has(ref.key)) {
      stats.ignored += 1
      continue
    }
    const id = findingId('dangling', ref.file, ref.key)
    if (byId.has(id)) continue
    byId.set(id, {
      id,
      kind: 'dangling',
      severity: severityOf(ref.file),
      object: { file: ref.file, line: ref.line },
      ref: ref.ref,
      key: ref.key,
      evidence: 'ссылка на путь, которого нет в дереве',
      norm: 'integrity',
      found_by: 'dangling',
    })
  }
  if (agentsText !== null) {
    for (const finding of reviewFindings('AGENTS.md', agentsText, { today, ttl })) {
      if (!byId.has(finding.id)) byId.set(finding.id, finding)
    }
  }
  const findings = [...byId.values()].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.kind.localeCompare(b.kind) ||
      a.object.file.localeCompare(b.object.file) ||
      a.object.line - b.object.line,
  )
  const counts = { dangling: 0, expired: 0, 'no-review': 0, P1: 0, P2: 0, P3: 0 }
  for (const f of findings) {
    counts[f.kind] = (counts[f.kind] || 0) + 1
    counts[f.severity] += 1
  }
  return { findings, counts, stats }
}

function printFindings(findings, limit = 15) {
  for (const f of findings.slice(0, limit)) {
    const arrow = f.kind === 'dangling' ? `→ ${f.ref}` : `→ «${f.ref}»`
    console.log(`${f.severity} ${f.id} ${f.kind.padEnd(9)} ${f.object.file}:${f.object.line} ${arrow}`)
  }
  if (findings.length > limit) console.log(`… ещё ${findings.length - limit}`)
}

export const WEIGHT_BUDGET_LINES = 200

/**
 * Четыре нормы: каждая — 0..100, где 100 — здорово. Пульс — худшая, не среднее.
 * Формулы — docs/norma/contract.md §«Четыре нормы».
 */
export function computeNorms({ agentsText = '', registry = { rules: [] }, scan = null } = {}) {
  const lines = agentsText ? agentsText.split('\n').length : 0
  const weight = lines ? Math.min(100, Math.round((WEIGHT_BUDGET_LINES / lines) * 100)) : 0
  const refs = (scan && scan.stats && scan.stats.refs) || 0
  const dangling = (scan && scan.counts && scan.counts.dangling) || 0
  const integrity = refs ? Math.round((1 - dangling / refs) * 100) : 0
  const rules = (registry && registry.rules) || []
  const covered = rules.filter((r) => r && r.check && r.kind !== 'manual').length
  const coupling = rules.length ? Math.round((covered / rules.length) * 100) : 0
  const sections = (scan && scan.stats && scan.stats.sections) || 0
  const stale =
    ((scan && scan.counts && scan.counts['no-review']) || 0) +
    ((scan && scan.counts && scan.counts.expired) || 0)
  const freshness = sections ? Math.round(((sections - stale) / sections) * 100) : 0
  const pulse = Math.min(weight, integrity, coupling, freshness)
  return { weight, integrity, coupling, freshness, pulse }
}

function saveRun(result, startedAt, norms) {
  mkdirSync(RUNTIME_DIR, { recursive: true })
  const ts = new Date().toISOString()
  const lines = result.findings.map((f) => JSON.stringify({ schema_version: SCHEMA_VERSION, ...f, ts }))
  writeFileSync(FINDINGS_FILE, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8')
  writeFileSync(
    LAST_RUN_FILE,
    JSON.stringify(
      {
        schema_version: SCHEMA_VERSION,
        ts,
        findings: result.findings.length,
        counts: result.counts,
        stats: result.stats,
        norms,
        duration_ms: Date.now() - startedAt,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  )
}

function readFindings() {
  if (!existsSync(FINDINGS_FILE)) return []
  return readFileSync(FINDINGS_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

/** Пути, которые git игнорирует (ключи в ops/ssh, сборка journal/dist), — не корпус. */
function gitIgnoredList(keys) {
  if (keys.length === 0 || process.env.NORMA_NO_GIT_IGNORE === '1') return []
  try {
    const out = execFileSync('git', ['check-ignore', '--stdin'], {
      cwd: ROOT,
      input: keys.join('\n'),
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
    return out.split('\n').filter(Boolean)
  } catch (error) {
    // код 1 — ничего не игнорируется; прочий сбой — не блокируем скан
    if (error && error.status !== 1) console.error('norma: git check-ignore —', error.message)
    return []
  }
}

/** Код выхода: 2 — источников нет (слепой прогон — не «чисто»), 1 — есть P1, 0 — прочее. */
export function exitCodeFor({ counts, stats }) {
  if (!stats || stats.files === 0) return 2
  if (counts && counts.P1 > 0) return 1
  return 0
}

function main(argv) {
  const args = new Set(argv.slice(2))
  if (args.has('cut')) {
    const idAt = argv.indexOf('--package')
    const id = idAt > -1 ? argv[idAt + 1] : ''
    if (!id) {
      console.error('norma cut: нужен --package <id> (черновик из var/norma/packages)')
      return 2
    }
    let pkg
    try {
      pkg = JSON.parse(readFileSync(join(RUNTIME_DIR, 'packages', id + '.json'), 'utf8'))
    } catch (error) {
      console.error('norma cut: пакет не читается —', id, error && error.message)
      return 2
    }
    const dateAt = argv.indexOf('--date')
    const today = dateAt > -1 && argv[dateAt + 1] ? new Date(argv[dateAt + 1] + 'T00:00:00Z') : new Date()
    const items = (pkg.findings || []).map((f) => ({
      ...f, kind: f.kind || pkg.kind,
      object: f.object || { file: f.file, line: f.line },
    }))
    const plan = buildCutPlan(items, { root: ROOT, today })
    if (args.has('--json')) console.log(JSON.stringify(plan, null, 2))
    else printCut(plan)
    if (!args.has('--apply')) {
      console.log('\nчерновик среза: файлы не изменены (--apply — только после «да» владельца)')
      return 0
    }
    if (!plan.items.length) {
      console.error('norma cut: резать нечего')
      return 0
    }
    const git = (extra) => execFileSync('git', ['-C', ROOT, ...extra], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    let restoredFrom = ''
    try { restoredFrom = git(['rev-parse', 'HEAD']) } catch { /* не git — restored_from пуст */ }
    for (const file of plan.files) writeFileSync(join(ROOT, file.file), file.text, 'utf8')
    const batch = cutBatchId(new Date())
    const ids = plan.items.map((item) => item.id)
    const files = plan.files.map((file) => file.file)
    let commit = ''
    try {
      git(['add', '--', ...files])
      execFileSync('git', ['-C', ROOT, 'commit', '-m', 'docs(norma): cut ' + batch, '--', ...files], { stdio: 'ignore' })
      commit = git(['rev-parse', 'HEAD'])
    } catch (error) {
      console.error('norma cut: правки записаны, но коммит не сделан —', error && error.message)
    }
    const ledger = writeCutLedger(RUNTIME_DIR, {
      ts: new Date().toISOString(),
      kind: 'cut',
      batch,
      package: pkg.id || id,
      ids,
      files,
      restored_from: restoredFrom,
      commit: commit || null,
      status: 'applied',
      items: plan.items.map((item) => ({
        id: item.id, file: item.file, line: item.line, ref: item.ref, before: item.before, after: item.after, changes: item.changes,
      })),
    })
    try {
      for (const item of plan.items) {
        emit({
          type: 'norma.finding',
          data: {
            id: item.id, kind: item.kind, severity: item.severity,
            object: { file: item.file, line: item.line },
            norm: item.kind === 'dangling' ? 'integrity' : 'freshness',
          },
        })
      }
      if (commit) emit({ type: 'norma.cut', data: { batch, ids, restored_from: restoredFrom, commit } })
    } catch (error) {
      console.error('norma: событие шины не записано —', error && error.message)
    }
    console.log(`срез ${batch}: ${plan.items.length} находок, ${files.length} файлов · журнал ${ledger} · коммит ${commit || '—'}`)
    return 0
  }
  if (args.has('restore')) {
    const batchAt = argv.indexOf('--batch')
    const batch = batchAt > -1 ? argv[batchAt + 1] : ''
    if (!batch) {
      console.error('norma restore: нужен --batch <id>')
      return 2
    }
    let ledgerText = ''
    try {
      ledgerText = readFileSync(join(RUNTIME_DIR, 'ledger.jsonl'), 'utf8')
    } catch { /* журнала нет */ }
    const row = findCutRow(ledgerText, batch)
    const plan = restorePlan(row)
    if (!plan) {
      console.error('norma restore: среза нет в журнале —', batch)
      return 2
    }
    let viaGit = false
    try {
      execFileSync('git', ['-C', ROOT, 'rev-parse', '--verify', '--quiet', plan.restoredFrom + '^{commit}'], { stdio: 'ignore' })
      execFileSync('git', ['-C', ROOT, 'checkout', plan.restoredFrom, '--', ...plan.files], { stdio: 'inherit' })
      viaGit = true
    } catch { /* restored_from недоступен (rebase/squash) — откат по before/after журнала */ }
    if (viaGit) {
      console.log(`откат ${batch}: ${plan.files.length} файлов возвращены из ${plan.restoredFrom} — коммит: git commit -m "revert(norma): restore ${batch}"`)
    } else {
      let total = 0
      for (const file of plan.files) {
        const full = join(ROOT, file)
        const items = (row.items || []).filter((item) => item.file === file)
        const changes = items.flatMap((item) => (Array.isArray(item.changes) ? item.changes : [{ line: item.line, before: item.before, after: item.after }]))
        let text = ''
        try { text = readFileSync(full, 'utf8') } catch { console.error('norma restore: файл не читается —', file); return 2 }
        const res = restoreFromChanges(text, changes)
        if (res.restored === 0) { console.error('norma restore: в', file, 'нечего возвращать (строки уже иные)'); continue }
        writeFileSync(full, res.text, 'utf8')
        total += res.restored
      }
      console.log(`откат ${batch}: ${plan.files.length} файлов, строк возвращено ${total} (restored_from недоступен — по before/after из ledger) — коммит: git commit -m "revert(norma): restore ${batch}"`)
    }
    return 0
  }
  if (args.has('package')) {
    const limitAt = argv.indexOf('--limit')
    const limit = limitAt > -1 ? Number(argv[limitAt + 1]) || 10 : 10
    const kindAt = argv.indexOf('--kind')
    const kind = kindAt > -1 ? argv[kindAt + 1] : 'dangling'
    let findings = readFindings()
    if (findings.length === 0) {
      const fresh = scanCorpus({ resolveIgnored: gitIgnoredList })
      let agentsText = ''
      let registry = { rules: [] }
      try {
        agentsText = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
      } catch { /* нет файла — норма веса 0 */ }
      try {
        registry = JSON.parse(readFileSync(join(ROOT, 'docs', 'rules', 'registry.json'), 'utf8'))
      } catch { /* нет реестра — сцепление 0 */ }
      saveRun(fresh, Date.now(), computeNorms({ agentsText, registry, scan: fresh }))
      findings = fresh.findings
    }
    const exclude = args.has('--live')
      ? ['docs/backlog.md', 'docs/history/', 'docs/sessions/', 'docs/reports/']
      : []
    const perFileAt = argv.indexOf('--per-file')
    const perFile = perFileAt > -1 ? Number(argv[perFileAt + 1]) || 2 : 2
    const pkg = buildPackage(findings, { kind, limit, exclude, perFile })
    if (pkg.items === 0) {
      console.error(`norma package: находок «${kind}» нет`)
      return 0
    }
    const paths = writePackage(RUNTIME_DIR, pkg)
    if (args.has('--json')) console.log(JSON.stringify(pkg, null, 2))
    else printPackage(pkg)
    console.log(`\nчерновик: ${paths.file} · журнал: ${paths.ledger} · ничего не изменено`)
    return 0
  }
  if (args.has('list')) {
    const findings = readFindings()
    if (findings.length === 0) {
      console.log('прогонов ещё не было — запусти: node scripts/norma.mjs')
      return 0
    }
    printFindings(findings)
    const last = existsSync(LAST_RUN_FILE) ? JSON.parse(readFileSync(LAST_RUN_FILE, 'utf8')) : null
    console.log(`\nвсего ${findings.length}${last ? ` · прогон ${last.ts} · ${last.duration_ms} мс` : ''}`)
    return 0
  }

  const startedAt = Date.now()
  let result
  try {
    result = scanCorpus({ resolveIgnored: gitIgnoredList })
  } catch (error) {
    console.error('norma: сканер упал —', error && error.message)
    return 2
  }
  if (result.stats.files === 0) {
    console.error('norma: источников нет — прогон слепой, это не «чисто»')
    return 2
  }
  let agentsText = ''
  let registry = { rules: [] }
  try {
    agentsText = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
  } catch { /* нечего мерить — норма веса будет 0 */ }
  try {
    registry = JSON.parse(readFileSync(join(ROOT, 'docs', 'rules', 'registry.json'), 'utf8'))
  } catch { /* нет реестра — сцепление 0 */ }
  const norms = computeNorms({ agentsText, registry, scan: result })
  saveRun(result, startedAt, norms)
  const dur = Date.now() - startedAt
  try {
    if (process.env.NORMA_NO_EVENT === '1') throw Object.assign(new Error('выключено NORMA_NO_EVENT'), { quiet: true })
    emit({ type: 'norma.scan', data: { findings: result.findings.length, p1: result.counts.P1, norms, duration_ms: dur } })
  } catch (error) {
    if (!(error && error.quiet)) console.error('norma: событие шины не записано —', error && error.message)
  }

  if (args.has('--json')) {
    console.log(JSON.stringify({ ts: new Date().toISOString(), ...result, norms, duration_ms: dur }, null, 2))
  } else {
    if (!args.has('--check')) printFindings(result.findings)
    const { counts, stats } = result
    console.log(
      `\nфайлов ${stats.files} · проверяемых ссылок ${stats.refs} · разделов ${stats.sections}` +
        `\nнаходок ${result.findings.length}: P1 ${counts.P1}, P2 ${counts.P2}, P3 ${counts.P3}` +
        ` (dangling ${counts.dangling}, expired ${counts.expired}, no-review ${counts['no-review']})` +
        `\nнормы: вес ${norms.weight} · целостность ${norms.integrity} · сцепление ${norms.coupling} · свежесть ${norms.freshness} · пульс ${norms.pulse}` +
        `\n${dur} мс · ${FINDINGS_FILE}`,
    )
  }

  const code = exitCodeFor(result)
  if (code === 1) console.error(`norma: ${result.counts.P1} находок P1`)
  return code
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv)
}
