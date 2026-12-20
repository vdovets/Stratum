#!/usr/bin/env node
/**
 * @file scripts/counters-guard.mjs
 * @role Страж счётчиков дел: канон очереди (ledger) читается порталом, завершённые
 *       сессии не считаются активными, задачи реестра покрыты status.json.
 * @usage node scripts/counters-guard.mjs --check [--root PATH] [--require-ledger] [--json]
 * @exports auditCounters, collectAudit, main
 * @invariants Только читает; exit 1 при расхождении, 0 при норме.
 *
 * Зачем: 20–21.12.2026 выяснилось, что портал «Долги» показывал 251 открытый пункт
 * из старого docs/backlog.md при 98 в ledger, диспетчер считал активными 23 карточки
 * при одной в индексе, а docs/tasks/status.json знал 16 задач из 33. Причина —
 * разные источники и вывод состояния без финальных статусов. Страж не даёт вернуться.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { deriveState, parseCard, sharedRoot } from './session-dispatcher.mjs'
import { ledgerStats } from './lib/duty-ledger.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const FINAL_STATUS = /^(влито|всё влито|архив|выложено|готово|завершен|закрыт|выполнено|done|closed)/i
const SKIP_CARDS = new Set(['_template.md', 'active.md'])
const DERIVE_CASES = [
  [{ status: 'влито' }, 'archived'],
  [{ status: 'выложено 1.23.3, 1.23.4 в PR' }, 'archived'],
  [{ status: 'готово' }, 'archived'],
  [{ status: 'завершена' }, 'archived'],
  [{ status: 'всё влито; портал 1.37.1 выложен' }, 'archived'],
  [{ status: '' }, 'archived'],
  [{}, 'archived'],
  [{ status: 'handoff' }, 'parked'],
  [{ status: 'ждёт ревью' }, 'ready'],
  [{ status: 'в работе' }, 'active'],
  [{ state: 'parked', status: 'в работе' }, 'parked'],
]

/** Чистая проверка инвариантов: удобно тестировать без файлов. */
export function auditCounters({
  cards = [],
  registryIds = [],
  statusTasks = [],
  portalBuild = '',
  deployScript = '',
  backlogText = '',
  ledgerText = null,
  requireLedger = false,
} = {}) {
  const errors = []
  for (const [input, expected] of DERIVE_CASES) {
    const got = deriveState(input)
    if (got !== expected) errors.push(`deriveState(${JSON.stringify(input)}) = ${got}, ожидалось ${expected}`)
  }
  const active = []
  for (const card of cards) {
    if (card.state !== 'active') continue
    active.push(card)
    const status = String(card.status || '').trim()
    if (!status || FINAL_STATUS.test(status)) {
      errors.push(`активная карточка с завершённым/пустым статусом: ${card.file} (${status || 'пусто'})`)
    }
  }
  const statusIds = new Set(statusTasks.map((task) => task.id))
  const missing = registryIds.filter((id) => !statusIds.has(id))
  if (missing.length) errors.push(`docs/tasks/status.json не покрывает ${missing.length} задач реестра: ${missing.join(', ')}`)
  if (!registryIds.length) errors.push('docs/tasks/registry.json пуст или не прочитан')
  if (!portalBuild.includes("LEDGER = os.path.join(REPO, 'inbox', 'duty', 'ledger.md')")) {
    errors.push('docs/portal/build.py: нет LEDGER (канон очереди)')
  }
  if (!portalBuild.includes('def ledger_stats(') || !portalBuild.includes('_ledger_body()')) {
    errors.push('docs/portal/build.py: страница «Долги» не читает ledger через ledger_stats/_ledger_body')
  }
  if (portalBuild.includes('очередь из <code>docs/backlog.md</code>')) {
    errors.push('docs/portal/build.py: очередь снова берётся из устаревшего backlog')
  }
  if (!portalBuild.includes('Бэклог (история)')) {
    errors.push('docs/portal/build.py: бэклог не помечен как история')
  }
  if (!deployScript.includes('inbox/duty/ledger.md') || !deployScript.includes("$HBUILD/inbox/duty/ledger.md")) {
    errors.push('scripts/deploy-tgbridge.sh: ledger не передаётся в сборку портала')
  }
  if (!backlogText.includes('inbox/duty/ledger.md')) {
    errors.push('docs/backlog.md: нет пометки, что канон очереди — inbox/duty/ledger.md')
  }
  let ledger = null
  if (ledgerText === null) {
    if (requireLedger) errors.push('ledger недоступен, а он обязателен (--require-ledger)')
  } else {
    ledger = ledgerStats(ledgerText)
    if (ledger.open > ledger.total) errors.push(`ledger: открытых ${ledger.open} больше, чем строк ${ledger.total}`)
  }
  return {
    ok: errors.length === 0,
    errors,
    summary: {
      active: active.length,
      registry: registryIds.length,
      status: statusTasks.length,
      ledger: ledger ? { open: ledger.open, total: ledger.total, closedRefs: ledger.closedRefs } : null,
    },
  }
}

/** Собрать факты из репозитория и проверить. */
export function collectAudit({ root = ROOT, ledgerRoot = null, ledgerFile = null, requireLedger = false } = {}) {
  const read = (rel) => {
    try { return readFileSync(join(root, rel), 'utf8') } catch { return '' }
  }
  const cards = []
  try {
    const dir = join(root, 'docs', 'sessions')
    for (const name of readdirSync(dir).sort()) {
      if (!name.endsWith('.md') || SKIP_CARDS.has(name)) continue
      const card = parseCard(readFileSync(join(dir, name), 'utf8'), `docs/sessions/${name}`)
      cards.push({ file: name, state: card.state, status: card.status })
    }
  } catch (e) {
    return { ok: false, errors: [`docs/sessions не прочитан: ${e.message}`], summary: null }
  }
  let registryIds = []
  try {
    registryIds = JSON.parse(read('docs/tasks/registry.json')).tasks.map((task) => task.id)
  } catch (e) {
    return { ok: false, errors: [`docs/tasks/registry.json не прочитан: ${e.message}`], summary: null }
  }
  let statusTasks = []
  try {
    statusTasks = JSON.parse(read('docs/tasks/status.json')).tasks || []
  } catch (e) {
    return { ok: false, errors: [`docs/tasks/status.json не прочитан: ${e.message}`], summary: null }
  }
  const shared = ledgerRoot || (() => {
    try { return sharedRoot(root) } catch { return root }
  })()
  const file = ledgerFile || join(shared, 'inbox', 'duty', 'ledger.md')
  let ledgerText = null
  if (existsSync(file)) {
    try { ledgerText = readFileSync(file, 'utf8') } catch { ledgerText = null }
  }
  return auditCounters({
    cards,
    registryIds,
    statusTasks,
    portalBuild: read('docs/portal/build.py'),
    deployScript: read('scripts/deploy-tgbridge.sh'),
    backlogText: read('docs/backlog.md'),
    ledgerText,
    requireLedger,
  })
}

function parseArgs(argv) {
  const opts = { root: ROOT, json: false, requireLedger: false, check: false, ledgerFile: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') opts.json = true
    else if (arg === '--require-ledger') opts.requireLedger = true
    else if (arg === '--check') opts.check = true
    else if (arg === '--root') { opts.root = resolve(argv[++i] || ''); if (!argv[i]) throw new Error('--root без значения') }
    else if (arg === '--ledger') { opts.ledgerFile = resolve(argv[++i] || ''); if (!argv[i]) throw new Error('--ledger без значения') }
    else if (arg === '--help' || arg === '-h') { console.log('node scripts/counters-guard.mjs --check [--root PATH] [--require-ledger] [--json]'); return null }
    else throw new Error(`неизвестный аргумент: ${arg}`)
  }
  return opts
}

export function main(argv = process.argv.slice(2)) {
  let opts
  try { opts = parseArgs(argv) } catch (e) { console.error('ERROR: ' + e.message); return 2 }
  if (!opts) return 0
  const result = collectAudit({ root: opts.root, ledgerFile: opts.ledgerFile, requireLedger: opts.requireLedger })
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))
  } else if (result.ok) {
    const s = result.summary || {}
    const ledger = s.ledger ? `ledger open=${s.ledger.open} total=${s.ledger.total}` : 'ledger=n/a'
    console.log(`counters-guard: ok; ${ledger}; active=${s.active}; tasks=${s.status}/${s.registry}; портал читает ledger`)
  } else {
    for (const error of result.errors) console.error('ERROR: ' + error)
    console.error(`counters-guard: НАРУШЕНО (${result.errors.length})`)
  }
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
