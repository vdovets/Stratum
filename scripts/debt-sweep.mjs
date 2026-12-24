#!/usr/bin/env node
// debt-sweep — воскресная сводка долгов регламента в docs/backlog.md без ИИ.
//
// Читает inbox/duty/ledger.md (открытые `- [ ] P?`), группирует по важности,
// убирает явные дубли, дописывает раздел `## Из регламента` в docs/backlog.md
// (новые строки сверху) в коротком дереве от origin/main и открывает PR.
// Очередь вне git не правим (append-only): перенесённое помним в
// inbox/duty/debt-sweep-state.json — повторно не берём. Нет новых долгов — тишина.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { closedRefs } from './lib/duty-ledger.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const LEDGER = join('inbox', 'duty', 'ledger.md')
const STATE = join('inbox', 'duty', 'debt-sweep-state.json')
const BACKLOG = join('docs', 'backlog.md')
const SECTION = '## Из регламента'

function sha1(text) {
  return createHash('sha1').update(String(text)).digest('hex')
}
export function mskDate(now = new Date()) {
  return new Date(now.getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10)
}
export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[`*_«»"']/g, '')
    .replace(/[–—-]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, '')
    .trim()
}
/** Открытые строки очереди: {priority, date, text, key} по порядку. */
/** Открытые строки очереди: {priority, date, text, key} по порядку. */
export function parseLedger(text) {
  const out = []
  const closed = closedRefs(text)
  const lines = String(text || '').split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    if (closed.has(i + 1)) continue
    const m = /^\s*-\s*\[\s*\]\s+(P[0-3])\.\s*(?:(\d{4}-\d{2}-\d{2})\s*[:—-]?\s*)?(.*)$/.exec(line)
    if (!m) continue
    const priority = m[1]
    const date = m[2] || ''
    const body = m[3].trim().replace(/\s+/g, ' ')
    if (!body) continue
    out.push({ priority, date, text: body, key: sha1(priority + '|' + normalizeText(body)) })
  }
  return out
}
/** Новые строки: не переносились раньше и нет в уже существующем разделе бэклога. */
export function selectNew(items, moved = {}, existingBacklog = '') {
  const seen = new Set()
  const backlogNorm = normalizeText(existingBacklog)
  const out = []
  for (const it of items) {
    if (moved[it.key] || seen.has(normalizeText(it.text))) continue
    if (backlogNorm.includes(normalizeText(it.text).slice(0, 90))) continue
    seen.add(normalizeText(it.text))
    out.push(it)
  }
  const order = { P0: 0, P1: 1, P2: 2, P3: 3 }
  return out.sort((a, b) => (order[a.priority] - order[b.priority]) || String(b.date).localeCompare(String(a.date)))
}
export function backlogRow(it, today) {
  return `- **${it.priority}.** ${it.text} (${it.date || today}, регламент)`
}
/** Вставка раздела: если есть — новые строки сверху; иначе раздел в конце файла. */
export function mergeBacklog(text, rows) {
  if (!rows.length) return { text, changed: false }
  const block = rows.join('\n')
  const lines = String(text || '')
  const idx = lines.indexOf(SECTION)
  if (idx === -1) {
    const sep = lines.endsWith('\n') ? '\n' : '\n\n'
    return { text: lines + sep + SECTION + '\n\n' + block + '\n', changed: true }
  }
  const afterHeading = lines.indexOf('\n', idx)
  if (afterHeading === -1) return { text: lines + '\n\n' + block + '\n', changed: true }
  return { text: lines.slice(0, afterHeading + 1) + '\n' + block + '\n' + lines.slice(afterHeading + 1), changed: true }
}
export function loadMoved(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')).moved || {} } catch { return {} }
}
export function saveMoved(path, moved) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ version: 1, updated: new Date().toISOString(), moved }, null, 2) + '\n')
}
function run(cmd, args, cwd) {
  const res = spawnSync(cmd, args, { cwd, encoding: 'utf8' })
  if (res.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${(res.stderr || res.stdout || '').slice(0, 300)}`)
  return res.stdout
}
function git(args, cwd) { return run('git', ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local', ...args], cwd) }

function main() {
  const today = mskDate()
  const ledgerPath = join(ROOT, LEDGER)
  if (!existsSync(ledgerPath)) { console.log('очередь долгов пуста — нечего сводить'); return 0 }
  const items = parseLedger(readFileSync(ledgerPath, 'utf8'))
  if (!items.length) { console.log('открытых долгов нет'); return 0 }
  const statePath = join(ROOT, STATE)
  const moved = loadMoved(statePath)

  const wt = join(ROOT, '.worktrees', `debt-${today}`)
  const branch = `docs/debt-sweep-${today}`
  if (existsSync(wt)) { console.log(`дерево ${wt} уже есть — пропуск`); return 0 }
  run('git', ['-C', ROOT, 'fetch', '-q', 'origin', '--prune'])
  const originBacklog = run('git', ['-C', ROOT, 'show', `origin/main:${BACKLOG}`])
  const fresh = selectNew(items, moved, originBacklog)
  if (!fresh.length) { console.log('новых долгов для свода нет — тишина'); return 0 }

  git(['-C', ROOT, 'worktree', 'add', '-q', wt, '-b', branch, 'origin/main'])
  const backlogPath = join(wt, BACKLOG)
  const merged = mergeBacklog(readFileSync(backlogPath, 'utf8'), fresh.map((it) => backlogRow(it, today)))
  writeFileSync(backlogPath, merged.text)
  const cardRel = `docs/sessions/${today}-debt-sweep.md`
  writeFileSync(join(wt, cardRel), [
    '---',
    `topic: Свод долгов регламента — ${today}`,
    `branch: ${branch}`,
    `worktree: ${wt}`,
    'pr: —',
    'status: готово',
    'state: archived',
    `last-touched: ${today}`,
    `date: ${today}`,
    'guards: pending',
    'приёмка: 0 вопросов — автоматический свод долгов',
    'долгов заведено: 0 / в очереди: 0',
    '---',
    `# Свод долгов регламента — ${today}`,
    '## Цель и контракт',
    `Перенести новые строки из inbox/duty/ledger.md в раздел «Из регламента» docs/backlog.md; очередь не правится (append-only).`,
    '## План',
    '- [x] Свод собран скриптом.',
    'Портал: изменение только в docs/backlog.md; портал не затронут.',
    '## Сделано',
    `- Перенесено ${fresh.length} строк(и); PR создаётся автоматически.`,
    '## Сомнения',
    '- Автоматический свод без ИИ; стражи не запускались.',
    '## Проверки',
    '- node scripts/debt-sweep.mjs — свод и коммит скриптом.',
    '## Публикация',
    'нет',
    '## Дифф',
    `docs/backlog.md; ${cardRel}.`,
    '## Долги',
    '- нет',
    `проверено: ${today}, scripts/debt-sweep.mjs`,
    'Простыми словами: долги регламента сведены в бэклог автоматически.',
    'Без ИИ: свод, коммит и PR — скриптом.',
  ].join('\n') + '\n')
  git(['add', BACKLOG, cardRel], wt)
  git(['commit', '-q', '-m', `docs(backlog): регламент ${today}`], wt)
  git(['push', '-q', '-u', 'origin', branch], wt)
  const reason = 'регламент debt-sweep без модели: автоматическая ветка, DSH-сессии нет'
  const pr = run('node', [join(ROOT, 'scripts', 'gh-pr.mjs'), '--auto', '--title', `docs(backlog): свод регламента ${today}`, '--allow-no-guards=' + reason, '--allow-no-preflight=' + reason, '--body', `Автоматическая сводка долгов регламента (systemd-таймер debt-sweep): перенесено ${fresh.length} строк(и) из inbox/duty/ledger.md в раздел «Из регламента» docs/backlog.md; очередь не правилась (append-only), перенесённое помнит debt-sweep-state.json. Обход guards: ${reason}.\npreflight-bypass: ${reason}`], wt)
  const prLine = String(pr).split('\n').find((l) => l.includes('PR #')) || pr.trim().split('\n').slice(-1)[0]
  console.log(`свод: перенесено ${fresh.length}: ${fresh.map((f) => f.priority).join(', ')}; ${prLine}`)
  const nextMoved = { ...moved }
  for (const it of fresh) nextMoved[it.key] = today
  saveMoved(statePath, nextMoved)
  try {
    git(['-C', ROOT, 'worktree', 'remove', wt], ROOT)
    git(['-C', ROOT, 'branch', '-D', branch], ROOT)
  } catch { /* уборка не критична */ }
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = main() } catch (e) { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 }
}
