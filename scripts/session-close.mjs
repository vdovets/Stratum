#!/usr/bin/env node
/**
 * @file scripts/session-close.mjs
 * @role Закрытие сессии после мержа: карточка получает PR и статус «влито», индекс пересобирается.
 * @usage node scripts/session-close.mjs <номер PR | ветка> [--dry-run] [--card=docs/sessions/<файл>]
 * @invariants Только правит шапку своей карточки и пересобирает active.md; чужой код не трогает.
 * @exports pickCard, closeCard, findBranch
 */
import { execFileSync } from 'node:child_process'
import { expectedBlocks } from './lib/blocks-threshold.mjs'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { blocksReport } from './recall.mjs'
import { validateDebts } from './lib/session-debts.mjs'
import { liveClaims } from './session-claim.mjs'
import { goalPlanReport } from './goal-plan-check.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CARDS = join(ROOT, 'docs', 'sessions')
const TOKEN_FILE = join(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', cwd: ROOT }).trim(), '..', 'secrets', 'gh-token')
const SLUG = 'vdovets/Stratum'

const git = (args) => execFileSync('git', args, { encoding: 'utf8', cwd: ROOT }).trim()

/** Ветка PR: аргумент — ветка, либо «PR:<номер>» из API. */
export function findBranch(arg, { api = null } = {}) {
  if (/^\d+$/.test(arg)) {
    if (!api) throw new Error('нужен API, чтобы найти ветку по номеру PR')
    return api(arg)
  }
  return arg
}

/**
 * Карточка сессии: три ключа по порядку — номер ветки в `branch:`, ветка в истории
 * `branches:`, идентификатор сессии в `session:`. Раньше ключ был один (`branch:`),
 * и сессия со вторым PR не находила свою же карточку (9 карточек из 148, 14.12).
 */
export function pickCard(files, target = {}) {
  const { branch = '', session = '' } = typeof target === 'string' ? { branch: target } : target
  const heads = []
  for (const file of files) {
    if (!file.path.startsWith('docs/sessions/')) continue
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(file.text)
    if (!head) continue
    const field = (name) => {
      const line = head[1].split(/\r?\n/).find((item) => item.startsWith(name + ':'))
      return line ? line.slice(name.length + 1).trim() : ''
    }
    heads.push({
      path: file.path,
      title: field('topic'),
      session: field('session'),
      tokens: field('branch').split(/[→,+]/).map((t) => t.trim()).filter(Boolean),
      history: field('branches').replace(/^\s*\[|\]\s*$/g, '').split(/[,+]/).map((t) => t.trim()).filter(Boolean),
    })
  }
  if (session) {
    const hit = heads.find((item) => item.session === session)
    if (hit) return { path: hit.path, title: hit.title }
  }
  if (branch) {
    const active = heads.find((item) => item.tokens.includes(branch))
    if (active) return { path: active.path, title: active.title }
    const past = heads.find((item) => item.history.includes(branch))
    if (past) return { path: past.path, title: past.title }
  }
  return null
}

/** Шапка карточки: pr и status на «влито», остальное не трогаем. */
export function closeCard(text, { pr, sha, topic, today = new Date().toISOString().slice(0, 10) }) {
  let head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!head) throw new Error('в карточке нет шапки')
  let block = head[1]
  block = block.replace(/^pr:.*$/m, `pr: "#${pr} — влит ${sha}"`)
  block = block.replace(/^status:.*$/m, 'status: влито')
  // Архив: состояния диспетчера (18.12) — закрытая карточка не в работе.
  if (/^state:/m.test(block)) block = block.replace(/^state:.*$/m, 'state: archived')
  else block += '\nstate: archived'
  if (/^last-touched:/m.test(block)) block = block.replace(/^last-touched:.*$/m, `last-touched: ${today}`)
  else block += `\nlast-touched: ${today}`
  if (!/^guards:/m.test(block)) throw new Error('в карточке нет поля guards')
  if (topic && !/^topic:/m.test(block)) throw new Error('в карточке нет поля topic')
  return text.replace(head[0], `---\n${block}\n---`)
}

const LEAVE_RECORD = /оставлен[а-яё]*[^\n]{0,80}(?:ветк|дерев)|(?:ветк|дерев)[^\n]{0,80}оставлен/iu

function listWorktrees(root) {
  try {
    return execFileSync('git', ['-C', root, 'worktree', 'list', '--porcelain'], { encoding: 'utf8' })
      .split(/\r?\n/).filter((line) => line.startsWith('worktree ')).map((line) => line.slice(9).trim())
  } catch { return [] }
}

function localBranch(root, branch) {
  try { return Boolean(execFileSync('git', ['-C', root, 'branch', '--list', branch], { encoding: 'utf8' }).trim()) } catch { return false }
}

function cacheRootOf(root) {
  try {
    const common = execFileSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return dirname(common)
  } catch { return root }
}

/**
 * Гейт закрытия (18.12): ## Долги с исходом у каждого пункта, «нет» — с проверкой,
 * заявка снята, ветка/дерево убраны (или явная запись, почему оставлены).
 * Чистая функция для тестов: claims/worktrees/branchExists подменяются.
 */
export function closeGate({
  text, root = ROOT, today = new Date().toISOString().slice(0, 10), session = '',
  claims = null, worktrees = null, branchExists = null,
} = {}) {
  const errors = []
  const debts = validateDebts(text, { root, today })
  for (const error of debts.errors) errors.push('долги: ' + error)
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  const field = (name) => {
    if (!head) return ''
    const line = head[1].split(/\r?\n/).find((l) => l.startsWith(name + ':'))
    return line ? line.slice(name.length + 1).trim() : ''
  }
  const id = session || field('session') || (process.env.DSH_SESSION_ID || '').trim()
  const live = Array.isArray(claims) ? claims : liveClaims({ root: cacheRootOf(root) })
  if (id && live.some((claim) => claim.id === id || claim.session === id)) {
    errors.push(`заявка не снята (${id}) — node scripts/session-claim.mjs --release`)
  }
  const leave = LEAVE_RECORD.test(text)
  const worktree = field('worktree')
  if (!leave && worktree && !['—', '-', 'не зафиксировано', 'нет'].includes(worktree)) {
    const paths = Array.isArray(worktrees)
      ? worktrees.map((w) => (typeof w === 'string' ? w : w.path || ''))
      : listWorktrees(root)
    const full = root ? join(root, worktree) : null
    if (paths.some((p) => p === worktree || p === full || String(p).endsWith('/' + worktree.replace(/^\.?\//, '')))) {
      errors.push(`дерево не убрано: ${worktree} (или запишите, почему оставлено)`)
    }
  }
  const branches = field('branch').split(/[→,+]/).map((b) => b.trim())
    .filter((b) => b && !['—', '-', 'не зафиксировано'].includes(b))
  for (const branch of branches) {
    const exists = typeof branchExists === 'function' ? branchExists(branch) : localBranch(root, branch)
    if (exists && !leave) errors.push(`ветка не убрана: ${branch} (или запишите, почему оставлена)`)
  }
  return { ok: errors.length === 0, errors, debts }
}

function readCards() {
  return readdirSync(CARDS)
    .filter((name) => name.endsWith('.md') && name !== '_template.md' && name !== 'active.md')
    .map((name) => ({ path: 'docs/sessions/' + name, text: readFileSync(join(CARDS, name), 'utf8') }))
}

/**
 * Проверка правила «продукт → страница» по диффу сессии; отказ проверки не роняет
 * закрытие карточки. `run` подменяется в тесте — результат стабилен без git и сети.
 */
export function runPortalCheck({ base = 'origin/main', run = execFileSync, root = ROOT } = {}) {
  try {
    run('node', ['scripts/portal-sync.mjs', '--check', '--base', base], { cwd: root, stdio: 'inherit' })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.status || 1 }
  }
}

/**
 * Гейт «Простыми словами» на закрытии: итог сессии читают люди, а не лог шагов.
 * Правило было без проверки — три повтора подряд (S-2026-12-0088, 0090).
 * Счёт берётся из журнала сессии (`recall.mjs --blocks`), поэтому сессия без
 * единой строки не закроется молча.
 * @param {{steps?: number, blocks?: number}|null} report
 * @returns {{ok: boolean, failed?: string, warnings: string[]}}
 */
export function checkBlocks(report, { minBlocks = 1, ratioSteps = 40 } = {}) {
  // Fail-closed: «журнала нет» — это отказ, а не «прошли»: слепой гейт уже стоил
  // дороже (S-2026-12-0092, урок 10.12). Обход — только --allow-no-blocks с причиной.
  if (!report) return { ok: false, failed: 'журнал сессии не найден — проверка «Простыми словами» невозможна', warnings: [] }
  const steps = Number(report.steps) || 0
  const blocks = Number(report.blocks) || 0
  const warnings = []
  const expected = expectedBlocks(steps, ratioSteps)
  if (Array.isArray(report.unchecked)) {
    if (report.unchecked.length) {
      const shown = report.unchecked.slice(0, 5).map((r) => `ход ${r.turn}: нет ${r.missing.map((m) => `«${m}»`).join(' и ')}`).join('; ')
      const more = report.unchecked.length > 5 ? `; и ещё ${report.unchecked.length - 5}` : ''
      return { ok: false, failed: `в видимых репликах-итогах не хватает строк R-27 (${report.unchecked.length}): ${shown}${more}`, warnings }
    }
    if (report.visibleReplies === 0 && blocks < minBlocks) {
      return { ok: false, failed: `в сессии нет ни одной видимой реплики-итога с «Простыми словами» и «Без ИИ» (шагов ${steps})`, warnings }
    }
    if (blocks < expected) {
      warnings.push(`шагов ${steps}, строк «Простыми словами» ${blocks} — ожидалось не меньше ${expected} по норме ceil(шагов/40)`)
      return { ok: false, failed: `шагов ${steps}, строк «Простыми словами» ${blocks} — меньше нижней границы ${expected} по норме ceil(шагов/40)`, warnings }
    }
    return { ok: true, warnings }
  }
  // Старый формат отчёта без unchecked — прежний порог ceil(шагов/40).
  if (blocks < expected) {
    warnings.push(`шагов ${steps}, строк «Простыми словами» ${blocks} — ожидалось не меньше ${expected} по норме ceil(шагов/40)`)
  }
  if (blocks < minBlocks) {
    return { ok: false, failed: `в сессии нет ни одной строки «Простыми словами» (шагов ${steps})`, warnings }
  }
  return { ok: true, warnings }
}

/** Гейт цели и плана: в каждом прямом ходе человека должны быть create_goal и todo_write. */
export function checkGoalPlan(report) {
  if (!report) {
    return { ok: false, failed: 'журнал сессии не найден — проверка цели и плана невозможна', warnings: [] }
  }
  if (!report.ok) {
    const shown = report.violations.slice(0, 3).map((v) => `ход ${v.turn}: ${v.detail}`).join('; ')
    const more = report.violations.length > 3 ? `; и ещё ${report.violations.length - 3}` : ''
    return {
      ok: false,
      failed: `цель и план нарушены (${report.violations.length}): ${shown}${more}`,
      warnings: [],
    }
  }
  return { ok: true, warnings: [] }
}

/** Причина обхода гейта цели и плана: только с явным объяснением в выводе. */
function goalPlanGate() {
  const bypass = (process.argv.find((a) => a.startsWith('--allow-no-goal-plan=')) || '').split('=').slice(1).join('=').trim()
  const session = (process.env.DSH_SESSION_ID || '').trim()
  let report = null
  if (session) { try { report = goalPlanReport({ session }) } catch { report = null } }
  else console.log('внимание: DSH_SESSION_ID пуст — журнал этой сессии не определить')
  const gate = checkGoalPlan(report)
  if (gate.ok) return true
  if (bypass) {
    console.log('внимание: гейт «цель и план» обойдён — ' + bypass)
    return true
  }
  console.error('ошибка: ' + gate.failed)
  console.error('начните ход с create_goal и todo_write или обойдите: --allow-no-goal-plan="причина"')
  return false
}

/** Причина обхода гейта «Простыми словами»: только с явным объяснением в выводе. */
function blocksGate() {
  const bypass = (process.argv.find((a) => a.startsWith('--allow-no-blocks=')) || '').split('=').slice(1).join('=').trim()
  // Только журнал этой сессии: пустой id раньше означал «самый свежий журнал»,
  // то есть страж мог судить соседнюю сессию (находка Навигатора 14.12).
  const session = (process.env.DSH_SESSION_ID || '').trim()
  let report = null
  if (session) { try { report = blocksReport({ session }) } catch { report = null } }
  else console.log('внимание: DSH_SESSION_ID пуст — журнал этой сессии не определить')
  const gate = checkBlocks(report)
  for (const warning of gate.warnings) console.log('внимание: ' + warning)
  if (gate.ok) return true
  if (bypass) {
    console.log('внимание: гейт «Простыми словами» обойдён — ' + bypass)
    return true
  }
  console.error('ошибка: ' + gate.failed)
  console.error('допишите строку «Простыми словами: …» в отчёт или обойдите: --allow-no-blocks="причина"')
  return false
}

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const dryRun = process.argv.includes('--dry-run')
  // --commit: карточку и active.md сразу в коммит, а не в «закоммитьте потом».
  const commit = process.argv.includes('--commit')
  if (!args.length) {
    console.error('использование: node scripts/session-close.mjs <номер PR | ветка> [--dry-run]')
    return 2
  }
  // Гейт цели и плана — до любых правок карточки: ход без create_goal/todo_write
  // не должен закрываться молча (стандарт владельца 15.12).
  if (!goalPlanGate()) return 1
  // Гейт «Простыми словами» — до любых правок карточки: сессия без итоговой строки
  // не считается закрытой (S-2026-12-0088, 0090).
  if (!blocksGate()) return 1
  const token = existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, 'utf8').trim() : ''
  const api = (number) => {
    const out = execFileSync('curl', ['-fsSL', '-H', `Authorization: token ${token}`,
      `https://api.github.com/repos/${SLUG}/pulls/${number}`], { encoding: 'utf8' })
    const data = JSON.parse(out)
    if (!data.merged) throw new Error(`PR #${number} не влит`)
    return { branch: data.head.ref, sha: (data.merge_commit_sha || '').slice(0, 7), number }
  }
  let branch = args[0]
  let info = null
  if (/^\d+$/.test(branch)) {
    if (!token) { console.error('нет secrets/gh-token — передайте имя ветки'); return 2 }
    info = api(branch)
    branch = info.branch
  }
  if (!/^\d+$/.test(args[0])) {
    console.error('нужен номер PR: без него в карточке нечем доказать «влит» (фолбэк по ветке убран)')
    return 2
  }
  // --card: явный путь, когда ветка уже удалена и угадывать нечем.
  const explicit = (process.argv.find((a) => a.startsWith('--card=')) || '').split('=').slice(1).join('=').trim()
  const card = explicit
    ? { path: explicit.replace(/^\.\//, ''), title: '' }
    : pickCard(readCards(), { branch, session: (process.env.DSH_SESSION_ID || '').trim() })
  if (!card) { console.error('карточка для ветки не найдена: ' + branch); return 1 }
  const text = readFileSync(join(ROOT, card.path), 'utf8')
  const gate = closeGate({ text, root: ROOT })
  if (!gate.ok) {
    for (const error of gate.errors) console.error('ошибка: ' + error)
    return 1
  }
  const closed = closeCard(text, { pr: info.number, sha: info.sha, topic: card.title })
  if (!dryRun) {
    writeFileSync(join(ROOT, card.path), closed)
    execFileSync('node', ['scripts/sessions-index.mjs'], { cwd: ROOT, stdio: 'inherit' })
    if (commit) {
      try {
        execFileSync('git', ['add', card.path, 'docs/sessions/active.md'], { cwd: ROOT })
        execFileSync('git', ['commit', '-q', '-m', 'docs(sessions): close the ' + (card.title || 'session') + ' card'],
          { cwd: ROOT })
        console.log('карточка в коммите — запушьте и откройте docs-PR')
      } catch (e) {
        console.error('не смог закоммитить карточку: ' + (e.message || e))
      }
    } else {
      console.log('карточка изменена — закоммитьте её (или повторите с --commit)')
    }
  }
  console.log(`${dryRun ? 'будет закрыта' : 'закрыта'}: ${card.path} (${info.sha})`)
  // Правило портала: закрытие сессии — последний момент, когда видно, обновилась ли
  // книга. Зовём настоящую проверку по диффу ветки (база — origin/main: squash-мерж
  // не делает коммиты ветки предками main, поэтому дифф остаётся диффом сессии).
  const portal = runPortalCheck()
  if (!portal.ok) {
    console.error('портал: страница не обновлена — обновите источники и выложите: ' +
      'scripts/deploy-tgbridge.sh --portal-only')
  }
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exit(main())
}
