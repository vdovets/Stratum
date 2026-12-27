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
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkCard } from './check-session-card.mjs'
import { blocksReport } from './recall.mjs'
import { replyGate } from './lib/blocks-threshold.mjs'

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

/** Карточка: файл с закрытой шапкой --- и полями topic/date (handoff без шапки — не карточка). */
export function isCardText(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(String(text || ''))
  if (!match) return false
  return /^topic:/m.test(match[1]) && /^date:/m.test(match[1])
}

/** Карточка: явный путь или самая свежая карточка в docs/sessions. */
export function pickCard(explicit = '') {
  if (explicit) return explicit
  const dir = join(ROOT, 'docs', 'sessions')
  const names = readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'active.md' && n !== '_template.md')
  const stats = names.map((n) => ({ n, t: requireMtime(join(dir, n)) })).sort((a, b) => b.t - a.t)
  for (const item of stats) {
    try {
      if (isCardText(readFileSync(join(dir, item.n), 'utf8'))) return join('docs', 'sessions', item.n)
    } catch { /* нечитаемый файл пропускаем */ }
  }
  return ''
}

function requireMtime(path) {
  try { return Number(execFileSync('stat', ['-c', '%Y', path], { encoding: 'utf8' }).trim()) || 0 } catch { return 0 }
}

/** Текст секции «## План» карточки (до следующего раздела). */
export function planSection(cardText = '') {
  const out = []
  let inPlan = false
  let fence = null
  for (const raw of String(cardText).split(/\r?\n/)) {
    const fm = raw.match(/^[ ]{0,3}(`{3,}|~{3,})/)
    if (fm) {
      const tok = fm[1]
      if (!fence) fence = { ch: tok[0], len: tok.length }
      else if (tok[0] === fence.ch && tok.length >= fence.len) fence = null
      continue
    }
    if (fence) continue
    const h = raw.match(/^[ ]{0,3}##(?!#)[ \t]+(.*)$/)
    if (h) { inPlan = /^План(?:[ \t]|:|$)/i.test(h[1].trim()); continue }
    if (inPlan) out.push(raw)
  }
  return out.join('\n')
}

/** Пункт «Портал» ищется только в секции «## План», не в других разделах. */
export function planHasPortal(cardText = '') {
  return /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__)?Портал(?:\*\*|__)?(?:[ \t:]|$)/im.test(planSection(cardText))
}

export function collectFacts({ card = '', session = process.env.DSH_SESSION_ID || '', base = 'origin/main' } = {}) {
  const cardPath = pickCard(card)
  const cardAbs = cardPath ? join(ROOT, cardPath) : ''
  const cardText = cardAbs && existsSync(cardAbs) ? readFileSync(cardAbs, 'utf8') : ''
  const cardErrors = cardText ? checkCard(cardText, cardPath) : ['карточка не найдена']
  const planPortal = planHasPortal(cardText)
  const portal = run(['node', 'scripts/portal-sync.mjs', '--check', '--base', base])
  const links = run(['node', 'scripts/links-check.mjs'])
  const claims = run(['node', 'scripts/session-claim.mjs', '--list'])
  let blocks = null
  let blockCheck = null
  if (session) {
    try {
      blocks = blocksReport({ session })
      blockCheck = replyGate(blocks)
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

export function factsSnapshot(f) {
  return {
    frozenAt: new Date().toISOString(),
    base: f.base,
    cardPath: f.cardPath || null,
    cardErrors: f.cardErrors,
    planPortal: f.planPortal,
    portalOk: Boolean(f.portal?.ok),
    linksOk: Boolean(f.links?.ok),
    linksCount: linksCount(f.links?.out),
    blocks: f.blocks ? {
      steps: f.blocks.steps,
      replies: f.blocks.replies,
      blocks: f.blocks.blocks,
      visibleReplies: f.blocks.visibleReplies ?? null,
      unchecked: f.blocks.unchecked ?? null,
    } : null,
    status: f.status || '',
    diffStat: f.diffStat || '',
  }
}

/** Заморозить бриф для инцидента: файл + sha256, чтобы факты не уплыли позже. */
export function freezeBrief(brief, file) {
  const body = String(brief || '')
  const sha256 = createHash('sha256').update(body).digest('hex')
  const frozen = `<!-- frozen guard-facts sha256:${sha256} -->\n${body}\n`
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, frozen)
  return { file, sha256 }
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
    const unchecked = Array.isArray(f.blocks.unchecked) ? f.blocks.unchecked : []
    const verdict = f.blockCheck && f.blockCheck.ok ? 'ок' : 'ВНИМАНИЕ'
    lines.push(`- «Простыми словами» и «Без ИИ»: шагов ${f.blocks.steps}, видимых реплик-итогов ${f.blocks.visibleReplies ?? 0}, строк «Простыми словами» ${f.blocks.blocks}, без полной пары ${unchecked.length} — ${verdict}`)
    for (const r of unchecked.slice(0, 5)) lines.push(`  пропуск: ход ${r.turn} — нет ${r.missing.map((m) => `«${m}»`).join(' и ')}`)
    if (unchecked.length > 5) lines.push(`  … ещё ${unchecked.length - 5}`)
  } else {
    lines.push('- «Простыми словами» и «Без ИИ»: журнал сессии не найден (DSH_SESSION_ID пуст или сессия не записана)')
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
    if (a === '--out' || a === '--card' || a === '--session' || a === '--base' || a === '--freeze') {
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
    console.log('использование: node scripts/guard-facts.mjs [--card <путь>] [--session <id>] [--out <файл>] [--freeze <файл>] [--json]')
    process.exit(0)
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); process.exit(2) }
  const facts = collectFacts({ card: opts.card || '', session: opts.session || process.env.DSH_SESSION_ID || '', base: opts.base || 'origin/main' })
  const brief = formatBrief(facts)
  if (opts.out) {
    writeFileSync(opts.out, brief + '\n')
    console.log('бриф стражей записан: ' + relative(process.cwd(), opts.out))
  }
  if (opts.freeze) {
    const frozen = freezeBrief(brief, opts.freeze)
    console.log(`снимок фактов заморожен: ${relative(process.cwd(), frozen.file)} · sha256 ${frozen.sha256}`)
  }
  if (opts.json) console.log(JSON.stringify(facts, null, 2))
  else if (!opts.out) console.log(brief)
  else {
    console.log(`карточка: ${facts.cardErrors.length ? 'ошибки ' + facts.cardErrors.length : 'ок'}, портал: ${facts.portal.ok ? 'ок' : 'КРАСНЫЙ'}, ссылки: ${facts.links.ok ? 'ок' : 'КРАСНЫЕ'}, «Простыми словами»/«Без ИИ»: ${facts.blocks ? `${facts.blocks.unchecked?.length ?? '?'} пропусков из ${facts.blocks.visibleReplies ?? '?'} реплик` : 'нет журнала'}`)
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
