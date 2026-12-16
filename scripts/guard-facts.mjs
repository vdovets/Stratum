#!/usr/bin/env node
// guard-facts — детерминированный сбор фактов для трёх стражей Спирали.
//
// Зачем: стражи (Логик, Навигатор, Методист) платят токенами за то, что и так
// проверяется скриптами. Этот скрипт собирает карточку, портал, ссылки, заявки,
// дифф и счёт «Простыми словами» в один короткий бриф; модель получает готовые
// факты и судит только то, что не проверяется кодом.
//
//   node scripts/guard-facts.mjs [--card docs/sessions/<файл>.md] [--out /tmp/...]
//
// Сеть не нужна, файлы не меняет (кроме --out).

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkCard } from './check-session-card.mjs'
import { blocksReport } from './recall.mjs'
import { blocksShort } from './lib/blocks-threshold.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function run(args, { timeout = 120000 } = {}) {
  const res = spawnSync(args[0], args.slice(1), { cwd: ROOT, encoding: 'utf8', timeout })
  return { ok: res.status === 0, code: res.status, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** Карточка: явный путь или самая свежая карточка в docs/sessions. */
export function pickCard(explicit = '') {
  if (explicit) return explicit
  const dir = join(ROOT, 'docs', 'sessions')
  const names = readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'active.md' && n !== '_template.md')
  const stats = names.map((n) => ({ n, t: requireMtime(join(dir, n)) })).sort((a, b) => b.t - a.t)
  return stats.length ? join('docs', 'sessions', stats[0].n) : ''
}

function requireMtime(path) {
  try { return Number(execFileSync('stat', ['-c', '%Y', path], { encoding: 'utf8' }).trim()) || 0 } catch { return 0 }
}

export function collectFacts({ card = '', session = process.env.DSH_SESSION_ID || '', base = 'origin/main' } = {}) {
  const cardPath = pickCard(card)
  const cardAbs = cardPath ? join(ROOT, cardPath) : ''
  const cardText = cardAbs && existsSync(cardAbs) ? readFileSync(cardAbs, 'utf8') : ''
  const cardErrors = cardText ? checkCard(cardText, cardPath) : ['карточка не найдена']
  const planPortal = /^\s*(?:\d+[.)]\s*)?Портал(?:\s|:|$)/im.test(cardText)
  const portal = run(['node', 'scripts/portal-sync.mjs', '--check', '--base', base])
  const links = run(['node', 'scripts/links-check.mjs'])
  const claims = run(['node', 'scripts/session-claim.mjs', '--list'])
  let blocks = null
  let blockCheck = null
  if (session) {
    try {
      blocks = blocksReport({ session })
      blockCheck = blocksShort(blocks.steps, blocks.blocks)
    } catch { /* журнала нет */ }
  }
  const diffStat = factsDiffStat(git, base)
  const status = git(['status', '--porcelain'])
  return {
    cardPath,
    cardText,
    cardErrors,
    planPortal,
    portal: { ok: portal.ok, out: portal.out.slice(0, 800) },
    links: { ok: links.ok, out: links.out.slice(-400) },
    claims: claims.out.slice(0, 1200),
    blocks,
    blockCheck,
    diffStat,
    status,
    base,
  }
}

/** Дифф для стражей: коммиты ветки, рабочее дерево и untracked — без fallback на прошлый коммит. */
export function factsDiffStat(git, base = 'origin/main') {
  const parts = []
  const committed = git(['diff', '--stat', `${base}...HEAD`])
  if (committed) parts.push(committed)
  const working = git(['diff', '--stat', 'HEAD'])
  if (working) parts.push('рабочее дерево:\n' + working)
  const untracked = git(['ls-files', '--others', '--exclude-standard'])
  if (untracked) parts.push('untracked:\n' + untracked)
  return parts.join('\n')
}
/** Счёт файлов из вывода links-check (например, «(855 файлов)»); null — если его нет. */
export function linksCount(out) {
  const m = String(out || '').match(/\((\d+\s+файл[а-я]*)\)/)
  return m ? m[1] : null
}

export function formatBrief(f) {
  const lines = []
  lines.push('# Факты для стражей (собраны скриптом, без модели)')
  lines.push('')
  lines.push('## Автопроверки')
  lines.push(`- карточка: ${f.cardPath || '—'}; ошибок ${f.cardErrors.length}${f.cardErrors.length ? ' — ' + f.cardErrors.join('; ') : ''}; пункт «Портал» в плане: ${f.planPortal ? 'есть' : 'НЕТ'}`)
  lines.push(`- портал (portal-sync): ${f.portal.ok ? 'зелёный' : 'КРАСНЫЙ — ' + f.portal.out.replace(/\n/g, ' ').slice(0, 240)}`)
  const count = linksCount(f.links.out)
  lines.push(`- ссылки (links-check): ${f.links.ok ? 'зелёные' + (count ? ` (${count})` : '') : 'КРАСНЫЕ — ' + f.links.out.replace(/\n/g, ' ').slice(0, 240)}`)
  if (f.blocks) {
    const need = f.blockCheck ? f.blockCheck.need : '?'
    lines.push(`- «Простыми словами»: шагов ${f.blocks.steps}, реплик ${f.blocks.replies}, строк ${f.blocks.blocks} (нужно ${need}) — ${f.blockCheck && f.blockCheck.ok ? 'ок' : 'ВНИМАНИЕ'}`)
  } else {
    lines.push('- «Простыми словами»: журнал сессии не найден (DSH_SESSION_ID пуст или сессия не записана)')
  }
  lines.push(`- дерево: ${f.status ? f.status.split('\n').map((x) => x.trim()).join(', ') : 'чисто'}`)
  lines.push('')
  lines.push('## Заявки сессий')
  lines.push(f.claims || 'заявок нет')
  lines.push('')
  lines.push('## Дифф')
  lines.push(f.diffStat || '—')
  lines.push('')
  lines.push('## Карточка сессии')
  lines.push(f.cardText || '—')
  lines.push('')
  lines.push('Страж судит только то, что не проверяется кодом: связность, ожидания владельца, процесс.')
  return lines.join('\n')
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--out' || a === '--card' || a === '--session' || a === '--base') {
      out[a.slice(2)] = argv[i + 1] || ''
      i += 1
    } else if (a === '--json') out.json = true
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('использование: node scripts/guard-facts.mjs [--card <путь>] [--session <id>] [--out <файл>] [--json]')
    process.exit(0)
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); process.exit(2) }
  const facts = collectFacts({ card: opts.card || '', session: opts.session || process.env.DSH_SESSION_ID || '', base: opts.base || 'origin/main' })
  const brief = formatBrief(facts)
  if (opts.out) {
    writeFileSync(opts.out, brief + '\n')
    console.log('бриф стражей записан: ' + relative(process.cwd(), opts.out))
  }
  if (opts.json) console.log(JSON.stringify(facts, null, 2))
  else if (!opts.out) console.log(brief)
  else {
    console.log(`карточка: ${facts.cardErrors.length ? 'ошибки ' + facts.cardErrors.length : 'ок'}, портал: ${facts.portal.ok ? 'ок' : 'КРАСНЫЙ'}, ссылки: ${facts.links.ok ? 'ок' : 'КРАСНЫЕ'}, «Простыми словами»: ${facts.blocks ? `${facts.blocks.blocks}/${facts.blockCheck?.need}` : 'нет журнала'}`)
  }
  const problems = [
    facts.cardErrors.length ? 'карточка' : '',
    !facts.planPortal ? 'план без «Портал»' : '',
    !facts.portal.ok ? 'portal-sync' : '',
    !facts.links.ok ? 'links-check' : '',
    facts.blocks && facts.blockCheck && !facts.blockCheck.ok ? 'Простыми словами' : '',
  ].filter(Boolean)
  if (problems.length) console.error('внимание стражам: ' + problems.join(', '))
  process.exitCode = problems.length ? 1 : 0
}
