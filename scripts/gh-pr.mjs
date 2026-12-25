#!/usr/bin/env node
/**
 * @file scripts/gh-pr.mjs
 * @role Открыть PR для текущей ветки и включить авто-мерж (squash); обновить
 *       отставший PR — `--update`: rebase на origin/main, push --force-with-lease,
 *       авто-мерж заново; конфликт — код 1 и список файлов, без пуша и мержа.
 * @exports —
 *
 * Токен: <основное дерево>/secrets/gh-token (gitignored, 600). Значение никогда
 * не печатается. Если токена нет — печатается ссылка compare, PR открывает владелец.
 *
 * Никогда не мержит сам: авто-мерж только после зелёных проверок и «ветка впереди
 * main». По умолчанию авто-мерж включается для всех веток, КРОМЕ «опасных»
 * путей (`.github/`, `infra/`, `AGENTS.md`, `scripts/deploy-*`, `secrets/`) — их
 * всегда мержит владелец. Явные `--auto` / `--no-auto` переопределяют.
 *
 * Стражи: если для ветки есть карточка сессии, в ней должно быть поле
 * `guards: логик N, навигатор M, методист K`; `pending` и отсутствие поля —
 * отказ. Обход — `--allow-no-guards="причина"`, и та же причина должна быть в теле PR;
 * без карточки сессии (нет карточки с полем `branch:`) — тоже отказ.
 *
 * Использование:
 *   node scripts/gh-pr.mjs                 # авто-мерж, если нет опасных путей
 *   node scripts/gh-pr.mjs --auto          # авто-мерж даже для опасных путей
 *   node scripts/gh-pr.mjs --no-auto       # оставить мерж владельцу
 *   node scripts/gh-pr.mjs --draft         # черновик
 *   node scripts/gh-pr.mjs --title "feat: ..." --body "..."
 *   node scripts/gh-pr.mjs --update        # PR отстал: rebase, force-with-lease, авто-мерж
 *   node scripts/gh-pr.mjs --update --wait # + ждать проверки (итог в коде возврата)
 *   node scripts/gh-pr.mjs --recreate      # осознанно пересоздать PR (был закрытый на ветке)
 *   node scripts/gh-pr.mjs --update --timeout 900   # лимит ожидания проверок, секунды
 *
 * Код возврата: 0 — ок; 1 — ошибка/конфликт/красные проверки; 2 — не git/аргументы.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { shouldAutoMerge } from './lib/gh-policy.mjs'
import { preflightVerdict, guardPreflight as preflightDecision } from './lib/preflight-gate.mjs'
import { appendBypass, readLog, summaryLine, defaultLogFile, mainRoot } from './lib/bypass-log.mjs'
import { decideLimit, withSessionMarker, LIMIT as PR_LIMIT } from './lib/pr-limit.mjs'
import { run as runPreflight } from './pr-ready.mjs'
import { checkGuards, withBypassMarker } from './lib/gh-guards.mjs'
import { checkPortal } from './portal-sync.mjs'
import { liveClaims, overlap as claimOverlap } from './session-claim.mjs'
import { checkCard } from './check-session-card.mjs'
import { checkAcceptance, dropLateAcceptance } from './lib/acceptance.mjs'
import { emit } from './lib/spiral-events.mjs'

const argv = process.argv.slice(2)
const has = (flag) => argv.includes(flag)
const flagValue = (name) => {
  const eq = argv.find((arg) => arg.startsWith(name + '='))
  if (eq) return eq.slice(name.length + 1)
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : ''
}
const opt = (name, def) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}
const fail = (msg, code = 1) => {
  console.error('ошибка: ' + msg)
  process.exit(code)
}

// Строгая разборка аргументов: неизвестный флаг раньше молча игнорировался,
// и `--help`/`--status` открывали PR вместо подсказки (инцидент 09.12).
const USAGE = [
  'использование: node scripts/gh-pr.mjs [флаги]',
  '  (без флагов)          открыть PR для текущей ветки и включить авто-мерж',
  '  --auto | --no-auto    включить/не включать авто-мерж (опасные пути — см. ниже)',
  '  --draft               открыть черновиком',
  '  --title "..."        заголовок PR (по умолчанию — subject коммита)',
  '  --body "..."         тело PR (по умолчанию — короткая заготовка)',
  '  --base main           база PR',
  '  --update [--wait]     PR отстал: rebase на origin/main, push --force-with-lease',
  '  --timeout 900         лимит ожидания проверок в --wait, секунды',
  '  --recreate            пересоздать PR (на ветке был закрытый PR)',
  '  --allow-no-guards="причина"  обойти стражи, форму карточки и правило «одна ветка»; причина обязана быть в теле PR',
  '  --allow-late-acceptance="причина"  принять приёмку, написанную после кода; причина — в теле PR',
  '  --multi-branch="причина"     то же самое, когда карточка называет несколько веток (S-2026-12-0057)',
  '  --help, -h            эта подсказка',
  '  --allow-many-pr="причина"     обойти лимит двух открытых PR сессии (S-2026-12-0096)',
  '  --allow-no-preflight="причина"  обойти красный свой слой предполётных шагов (причина — строкой preflight-bypass: в теле PR)',
  '  --allow-no-portal="причина"  обойти правило «продукт меняется — страница тоже»',
  '  --allow-wip="причина"        обойти WIP-гейт диспетчера (≤2 PR, ≤3 claim, ≤5 вопросов)'
].join('\n')
const VALUE_FLAGS = new Set(['--title', '--body', '--timeout', '--base', '--allow-no-guards', '--multi-branch', '--allow-no-portal', '--allow-late-acceptance', '--allow-no-preflight', '--allow-many-pr', '--allow-wip'])
const BOOL_FLAGS = new Set([
  '--auto', '--no-auto', '--draft', '--update', '--wait', '--recreate', '--help', '-h',
])
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i]
  if (VALUE_FLAGS.has(arg)) { i += 1; continue }
  if ([...VALUE_FLAGS].some((flag) => arg.startsWith(flag + '='))) continue
  if (!BOOL_FLAGS.has(arg)) fail(`неизвестный аргумент: ${arg}\n${USAGE}`, 2)
}
if (has('--help') || has('-h')) {
  console.log(USAGE)
  process.exit(0)
}

const gitRaw = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/** Событие шины — факт для панели, а не условие PR: журнал недоступен — не падаем. */
function recordEvent(payload) {
  try {
    emit(payload)
  } catch (error) {
    if (process.env.SPIRAL_EVENTS_DEBUG) console.log('   событие: ' + error.message)
  }
}

/**
 * Предупреждение о чужих заявках: если дифф ветки задевает путь, который держит
 * соседняя живая сессия (scripts/session-claim.mjs), говорим об этом до PR.
 * Это сигнал договориться, а не запрет: PR не блокируется.
 */
function warnClaims() {
  try {
    const changed = execFileSync('git', ['diff', '--name-only', 'origin/main...HEAD'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)
    if (!changed.length) return
    const session = process.env.DSH_SESSION_ID || branch
    recordEvent({
      type: 'diff.touched',
      session,
      data: { branch, files: changed, count: changed.length },
    })
    for (const hit of claimOverlap(changed, liveClaims(), { session })) {
      console.log('   соседняя сессия: ' + hit.claim.topic + ' (' + hit.claim.id + ') держит ' +
        hit.paths.join(', ') + ' — договоритесь, если правите то же')
      recordEvent({
        type: 'claim.overlap',
        session,
        data: {
          stage: 'pr',
          paths: hit.paths,
          heldBy: hit.claim.id,
          heldTopic: hit.claim.topic || 'без темы',
          heldPaths: hit.claim.paths || [],
        },
      })
    }
  } catch { /* карты нет — не повод останавливать PR */ }
}
const git = (...a) => gitRaw(...a).trim()

let root, common
try {
  root = git('rev-parse', '--show-toplevel')
  common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
} catch {
  fail('не git-репозиторий', 2)
}
const mainTree = dirname(common)
const branch = git('rev-parse', '--abbrev-ref', 'HEAD')

// Опасные пути и решение об авто-мерже — в lib/gh-policy.mjs (тесты там же).

function changedFiles() {
  for (const base of ['origin/main', 'main']) {
    try {
      return git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
    } catch { /* нет такой базы — пробуем следующую */ }
  }
  return null
}

if (branch === 'main') fail('ветка main: PR делается из feat|fix|chore|docs/…')

const remote = git('remote', 'get-url', 'origin')
const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/)
// GitHub нужен только для PR и авто-мержа; rebase+push работают и без него (фикстуры).
const slug = process.env.GH_PR_SLUG && /^[^/]+\/[^/]+$/.test(process.env.GH_PR_SLUG)
  ? process.env.GH_PR_SLUG.split('/') : null
const ownerRepo = m ? { owner: m[1], repo: m[2] } : (slug ? { owner: slug[0], repo: slug[1] } : null)
const owner = ownerRepo ? ownerRepo.owner : null
const repo = ownerRepo ? ownerRepo.repo : null

const tokenFile = join(mainTree, 'secrets', 'gh-token')
const token = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''

const API = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '')

async function api(path, init = {}) {
  if (!ownerRepo) throw new Error('origin не GitHub — API недоступен')
  const res = await fetch(API + path, {
    ...init,
    signal: init.signal || AbortSignal.timeout(15000),
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'stratum-gh-pr',
      ...(init.headers || {}),
    },
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* not json */ }
  return { status: res.status, json, text }
}

const base = opt('--base', 'main')
const title = opt('--title', git('log', '-1', '--format=%s'))

// --- --update: PR отстал от базы -----------------------------------------

function findOpenPr() {
  return api(`/repos/${owner}/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)
    .then((res) => (Array.isArray(res.json) ? res.json[0] || null : null))
}

/** Открытый PR или признак ошибки API: ошибка не валит --update. */
async function findOpenPrSafe() {
  try {
    const res = await api(`/repos/${owner}/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)
    if (res.status >= 400) throw new Error('HTTP ' + res.status)
    return { ok: true, pr: Array.isArray(res.json) ? res.json[0] || null : null }
  } catch (error) { return { ok: false, error } }
}

async function findClosedPr() {
  const res = await api(`/repos/${owner}/${repo}/pulls?state=closed&head=${owner}:${encodeURIComponent(branch)}&per_page=10`)
  const list = Array.isArray(res.json) ? res.json.filter((pr) => !pr.merged_at) : []
  return list[0] || null
}

/** Если на ветке уже был закрытый PR — не пересоздаём молча (правило комментариев). */
const BYPASS_FILE = defaultLogFile(mainRoot())

/** Записать обход в журнал. Журнал — наблюдаемость: ошибка записи не валит PR. */
function noteBypass(type, reason, extra = {}) {
  if (!reason) return
  try {
    appendBypass(BYPASS_FILE, { type, reason, branch, session: process.env.DSH_SESSION_ID || '', ...extra })
  } catch { /* журнал не должен мешать PR */ }
}

/** Счёт обходов за неделю — одной строкой, чтобы «сколько раз мимо» знала команда. */
function printBypassLine() {
  try {
    console.log(summaryLine(readLog(BYPASS_FILE).items, { days: 7 }))
  } catch { /* нет журнала — нечего печатать */ }
}

/**
 * Лимит двух открытых PR на сессию (правило 14.12). Считается по метке
 * `session: <id>` в теле PR: у соседей свои метки, их это не касается.
 * Без токена или без метки проверка не применяется — и говорит об этом.
 */
async function guardPrLimit() {
  const session = (process.env.DSH_SESSION_ID || '').trim()
  if (!session) {
    console.log('лимит PR: метки сессии нет (DSH_SESSION_ID не задан) — не применяется')
    return true
  }
  if (!token || !ownerRepo) return true
  let open = []
  try {
    open = await api('/repos/' + owner + '/' + repo + '/pulls?state=open&per_page=100')
  } catch {
    console.log('лимит PR: список открытых PR не получен — проверка пропущена')
    return true
  }
  const verdict = decideLimit({ openPrs: open, sessionId: session, bypass: flagValue('--allow-many-pr') })
  if (verdict.ok) {
    if (verdict.bypassed) noteBypass('limit', verdict.bypassed)
    console.log('лимит PR: ' + verdict.reason)
    return true
  }
  console.error('ошибка: ' + verdict.reason)
  console.error('правило владельца 14.12: соседние сессии не ограничены, ограничена одна сессия')
  console.error('обход — --allow-many-pr="причина" (причина попадёт в журнал обходов)')
  return false
}

/**
 * Ворота диспетчера сессий (18.12): WIP ≤2 открытых PR, ≤3 claim, ≤5 вопросов.
 * Сеть/токен есть — блок; без сети и токена диспетчер сам выдаёт предупреждение и 0.
 * Обход — --allow-wip="причина" (пишется в журнал обходов, тип limit).
 */
function guardDispatcherWip() {
  const script = join(root, 'scripts', 'session-dispatcher.mjs')
  if (!existsSync(script)) return true
  let out = ''
  let code = 0
  try {
    out = execFileSync(process.execPath, [script, '--check', '--root', root], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: root,
    })
  } catch (error) {
    out = String(error.stdout || '') + String(error.stderr || '')
    code = error.status || 1
  }
  if (code === 0) {
    if (out.trim()) console.log('диспетчер: ' + out.trim().split('\n').join(' | '))
    return true
  }
  const reason = flagValue('--allow-wip').trim()
  if (reason.length >= 8) {
    noteBypass('limit', reason)
    console.log('диспетчер: WIP-гейт обойдён — ' + reason)
    return true
  }
  console.error('ошибка: диспетчер сессий — WIP выше лимита (≤2 открытых PR, ≤3 claim, ≤5 вопросов)')
  for (const line of out.trim().split('\n')) if (line) console.error('   ' + line)
  console.error('разберите очередь: node scripts/session-dispatcher.mjs --advice')
  console.error('обход — --allow-wip="причина" (причина попадёт в журнал обходов)')
  return false
}

async function guardClosedPr() {
  if (!token || !ownerRepo) return true
  let closed = null
  try { closed = await findClosedPr() } catch { return true }
  if (!closed) return true
  if (has('--recreate')) {
    console.log('внимание: на ветке уже был закрытый PR #' + closed.number +
      ' — пересоздаю по --recreate; ссылку на старый PR и перенос тредов внесите в тело')
    return true
  }
  console.error('ошибка: на ветке ' + branch + ' уже был закрытый PR #' + closed.number +
    ' (' + closed.html_url + ')')
  console.error('обсуждения не теряются: ту же правку обновляйте в старом PR — ' +
    'node scripts/gh-pr.mjs --update')
  console.error('если PR пересоздаётся осознанно (не та база, потерянный тред) — ' +
    'с --recreate и ссылкой на старый PR в теле')
  return false
}

/**
 * Правило «продукт меняется — страница портала меняется в том же PR»:
 * локальная проверка перед PR; в CI то же самое делает job portal.
 * Дифф не получен — это отказ, а не «можно» (fail-closed, урок 10.12).
 */
function guardPortal() {
  let files = null
  try { files = changedFiles() } catch { files = null }
  if (!files) {
    console.error('ошибка: не смог получить дифф от origin/main — проверьте базу (git fetch)')
    return false
  }
  const result = checkPortal({ files, body: opt('--body', ''), bypass: flagValue('--allow-no-portal') })
  if (result.ok) {
    if (result.bypassed) noteBypass('portal', result.bypassed)
    console.log('портал: ' + result.reason)
    return true
  }
  console.error('ошибка: ' + result.reason)
  for (const area of result.areas) console.error('  ' + area.name + ' → обновите: ' + area.hint)
  console.error('обоснованный обход: --allow-no-portal="причина" и portal-bypass: причина в теле PR')
  return false
}

/** Карточки сессий из запушенного HEAD: рабочее дерево может врать. */
function readHeadCards() {
  try {
    const list = git('ls-tree', '-r', '--name-only', 'HEAD', 'docs/sessions')
      .split('\n').map((item) => item.trim()).filter((item) => item.endsWith('.md'))
    return list.map((path) => ({ path, text: git('show', 'HEAD:' + path) }))
  } catch {
    return []
  }
}

/**
 * Предполётные шаги (`pr-ready`) внутри `gh-pr`: карточка на 42 строки, ручной
 * `active.md` и красный снимок релизов должны ловиться до PR, а не стражами потом.
 * Итог — решение, отдельно от побочных эффектов (тест — `scripts/gh-pr.test.mjs`).
 */
function guardPreflight(dirty) {
  // Гейт принадлежит этому рабочему пространству: в чужом клоне (фикстуры тестов,
  // сторонний репозиторий) скриптов pr-ready нет — честно пропускаем, а не краснеем.
  if (!existsSync(join(process.cwd(), 'scripts', 'pr-ready.mjs'))) {
    console.log('предполётные шаги: репозиторий без pr-ready — пропущено')
    return true
  }
  const files = changedFiles() || []
  const bypass = flagValue('--allow-no-preflight')
  const body = opt('--body', '')
  const verdict = preflightDecision({ dirty, files, body, bypass, runPreflight })
  // Витрина второго слоя: состояние репозитория целиком. Чужая красная карточка или
  // отставший снимок — не повод стоять этому PR, но и молчать нельзя (решение 14.12).
  const repoPass = runPreflight({ scope: 'repo', soft: true })
  const repoRed = (repoPass.steps || []).filter((step) => !step.ok)
  if (repoRed.length) {
    console.log('витрина (не блокирует PR): ' + repoRed.map((step) => step.name).join(', ') + ' — см. CI job versions')
    recordEvent({ type: 'preflight.repo-red', session: process.env.DSH_SESSION_ID || branch, data: { steps: repoRed.map((step) => step.name), branch } })
  }
  if (verdict.ok && verdict.kind === 'clean') return true
  if (verdict.ok) {
    noteBypass('preflight', verdict.bypassed)
    console.log('внимание: предполётные шаги обойдены (' + verdict.failed.join(', ') + ') — ' + verdict.bypassed)
    return true
  }
  if (verdict.kind === 'dirty') {
    console.error('ошибка: рабочее дерево не пустое — прогон проверял бы не то, что уедет в PR')
    for (const line of verdict.lines || []) console.error('   ' + line)
    console.error('закоммитьте или уберите правки, затем повторите (S-2026-12-0092)')
    return false
  }
  console.error('ошибка: предполётные шаги красные: ' + verdict.failed.join(', '))
  console.error('почему до PR, а не в CI: девять кругов 13.12 ждали те же гейты (S-2026-12-0086, 0092)')
  console.error('обход — --allow-no-preflight="причина" и строка preflight-bypass: та же причина в теле PR')
  return false
}

/** Стражи до публикации: pending, нет поля или карточки — PR не открываем. */
async function guardSessionGuards() {
  const behind = Number((() => { try { return git('rev-list', '--count', 'HEAD..origin/main') } catch { return '0' } })().trim()) || 0
  if (behind > 0) {
    const bypassBehind = flagValue('--allow-no-guards')
    if (bypassBehind && bypassBehind.trim().length < 8) { console.error('ошибка: причина обхода короче 8 символов — так не считается'); return false }
    const bodyBehind = opt('--body', '')
    const traced = bypassBehind && bodyBehind.toLowerCase().includes(bypassBehind.toLowerCase())
    if (!traced) {
      console.error('ошибка: PR рано — ветка отстала от origin/main на ' + behind + ' коммит(ов)')
      console.error('порядок: git fetch && git rebase origin/main → стражи → PR (protocol §7 п.2)')
      return false
    }
    noteBypass('branch', bypassBehind)
    console.log('внимание: отставание от main обойдено (' + behind + ') — ' + bypassBehind)
  }
  const cards = readHeadCards()
  // Индекс сессий собирается до PR: CI сверяет active.md с файлами (job versions).
  try { git('ls-files', '--error-unmatch', 'docs/sessions/active.md') } catch { /* индекса нет — пропускаем */ }
  try { execFileSync('node', ['scripts/sessions-index.mjs'], { cwd: process.cwd(), stdio: 'ignore' }) } catch { /* не критично */ }
  const check = checkGuards({ branch, files: cards })
  const isNewCard = (path) => {
    try { return git('ls-tree', '--name-only', 'origin/main', path).trim() === '' } catch { return true }
  }
  const cardErrors = check.ok
    ? cards.filter((c) => c.path === check.card && isNewCard(c.path)).flatMap((c) => checkCard(c.text, c.path))
    : []
  // Приёмка: класс S-2026-12-0053 повторялся трижды — проверяем носитель, а не слово «до».
  const firstCommitMs = (() => {
    try {
      // Первый коммит, который трогает код, а не документы: карточку пишут и после правок.
      const code = git('log', '--reverse', '--format=%ct', 'origin/main..HEAD', '--', '.', ':(exclude)docs/sessions').split('\n').filter(Boolean)[0]
      const any = git('log', '--reverse', '--format=%ct', 'origin/main..HEAD').split('\n').filter(Boolean)[0]
      const ts = code || any
      return ts ? Number(ts) * 1000 : null
    } catch { return null }
  })()
  // Приёмка судится у любой карточки из диффа: правка строки «приёмка:» в уже
  // влитой карточке обходила проверку (находка Методиста 14.12). Для не новой
  // карточки «нет строки приёмка:» — замечание, а не ошибка: старые карточки
  // писались до правила.
  const cardFromDiff = check.ok ? (cards.find((c) => c.path === check.card) || {}) : {}
  const cardText = check.ok ? cardFromDiff.text || '' : ''
  const cardIsNew = check.ok ? isNewCard(check.card) : false
  const repoRoot = (() => {
    try { return join(git('rev-parse', '--path-format=absolute', '--git-common-dir'), '..') } catch { return process.cwd() }
  })()
  const acceptance = cardText
    ? checkAcceptance({ cardText, root: repoRoot, stat: (file) => { try { return statSync(file).mtimeMs } catch { return null } }, firstCommitMs })
    : { errors: [], warnings: [] }
  // Приёмка «после кода» — ошибка. Осознанный обход: --allow-late-acceptance с
  // причиной в теле PR, иначе история снова теряет, почему приёмка опоздала.
  const lateReason = flagValue('--allow-late-acceptance')
  const late = dropLateAcceptance(acceptance.errors, lateReason)
  if (!cardIsNew) {
    // Старые карточки не обязаны иметь строку приёмки — но если строка есть,
    // её проверяют те же правила.
    const soft = late.errors.filter((item) => String(item).includes('нет строки «приёмка:»'))
    if (soft.length) {
      for (const item of soft) console.log('замечание: ' + item + ' (карточка влита до правила)')
      late.errors = late.errors.filter((item) => !soft.includes(item))
    }
  }
  if (late.bypassed) {
    const body = opt('--body', '')
    if (!body.toLowerCase().includes(lateReason.toLowerCase())) {
      console.error('ошибка: обход приёмки без следа — причина «' + lateReason + '» не найдена в теле PR')
      return false
    }
    noteBypass('acceptance', lateReason)
    console.log('внимание: приёмка после кода принята по причине: ' + lateReason)
  }
  acceptance.errors = late.errors
  for (const warning of acceptance.warnings) console.log('внимание: приёмка — ' + warning)

  // Приёмка — часть гейта: пустой список ошибок карточки не значит «можно».
  if (check.ok && cardErrors.length === 0 && acceptance.errors.length === 0) {
    console.log('стражи: ' + check.reason)
    return true
  }
  const problems = check.ok ? [...cardErrors, ...acceptance.errors] : [check.reason]
  const bypass = flagValue('--allow-no-guards') || flagValue('--multi-branch')
  if (bypass) {
    const body = opt('--body', '')
    if (!body.toLowerCase().includes(bypass.toLowerCase())) {
      console.error('ошибка: обход гейта без следа — причина «' + bypass + '» не найдена в теле PR')
      console.error('допишите причину в --body, чтобы она осталась в истории PR')
      return false
    }
    console.log('внимание: гейт стражей обойдён — ' + problems.join('; '))
    console.log('причина (в теле PR): ' + bypass)
    return true
  }
  for (const problem of problems) console.error('ошибка: PR рано — ' + problem)
  console.error('порядок: стражи → в шапке карточки «guards: логик N, навигатор M, методист K» → PR (protocol §7)')
  console.error('осознанный обход — с --allow-no-guards="причина" (или --multi-branch="причина") и той же причиной в теле PR')
  return false
}

/**
 * Маркеры обхода живут в теле PR, а `--update` его не переписывает: без этого
 * шага CI не видел причину обхода после обновления ветки (долг 13.12).
 */
async function syncBypassMarkers(pr) {
  if (!pr || !token) return
  const pairs = []
  const guardsReason = flagValue('--allow-no-guards') || flagValue('--multi-branch')
  if (guardsReason) noteBypass('guards', guardsReason)
  if (guardsReason) pairs.push(['guards-bypass', guardsReason])
  if (flagValue('--allow-no-portal')) pairs.push(['portal-bypass', flagValue('--allow-no-portal')])
  if (!pairs.length) return
  const current = String(pr.body || '')
  let body = current
  for (const [key, reason] of pairs) {
    if (new RegExp('^\\s*' + key + ':', 'mi').test(body)) continue
    body = body.replace(/\s+$/, '') + '\n\n' + key + ': ' + reason + '\n'
  }
  if (body === current) return
  const res = await api('/repos/' + owner + '/' + repo + '/pulls/' + pr.number, {
    method: 'PATCH',
    body: JSON.stringify({ body }),
  })
  console.log(res.ok ? 'тело PR: маркеры обхода дописаны' : 'тело PR не обновилось: ' + res.text)
}

async function enableAutoMerge(pr) {
  const decision = shouldAutoMerge({
    explicitAuto: has('--auto'),
    noAuto: has('--no-auto'),
    files: has('--auto') || has('--no-auto') ? [] : changedFiles(),
  })
  if (!decision.auto) {
    console.log('авто-мерж не включал: ' + decision.reason +
      ' — мерж за владельцем (--auto, если решено иначе)')
    return
  }
  const query = 'mutation($id:ID!,$m:PullRequestMergeMethod!){' +
    'enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$m})' +
    '{pullRequest{number url autoMergeRequest{enabledAt}}}}'
  const res = await fetch(API + '/graphql', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'stratum-gh-pr',
    },
    body: JSON.stringify({ query, variables: { id: pr.node_id, m: 'SQUASH' } }),
  })
  const json = await res.json()
  if (json.errors) {
    console.log('авто-мерж не включён: ' + json.errors.map((e) => e.message).join('; '))
    console.log('проверьте Settings → General → Allow auto-merge (docs/github-rules.md)')
  } else {
    console.log('авто-мерж включён: squash после зелёных проверок')
  }
}

function conflictedFiles() {
  try {
    return git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)
  } catch {
    return []
  }
}
/** Снимки, зависящие от origin/main и тегов: после rebase их пересобираем до push. */
const SNAPSHOT_STEPS = [
  { script: 'scripts/sessions-index.mjs', args: [], files: ['docs/sessions/active.md'] },
  { script: 'scripts/releases.mjs', args: ['--write'], files: ['docs/portal/releases.json'] },
  { script: 'scripts/maps-sync.mjs', args: ['--write'], files: ['docs/portal/tools.md', 'docs/portal/rules.md', 'docs/scripts/registry.json'] },
  { script: 'scripts/portal-claims.mjs', args: [], files: ['docs/portal/claims.json'] },
  { script: 'scripts/inventory.mjs', args: ['--write'], files: ['docs/recon/inventory.json', 'docs/recon/inventory-report.md'] },
]

/** Перед созданием PR: на чистом дереве обновить производные снимки и запушить. */
function syncSnapshotsBeforePr() {
  if (git('status', '--porcelain', '--untracked-files=no').trim()) return false
  const currentBranch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (!currentBranch || currentBranch === 'main' || currentBranch === 'master' || currentBranch === 'HEAD') return false
  const changed = new Set()
  for (const step of SNAPSHOT_STEPS) {
    if (!existsSync(join(root, step.script))) continue
    const check = spawnSync(process.execPath, [join(root, step.script), '--check'], { cwd: root, stdio: 'pipe' })
    if (check.status === 0) continue
    try {
      execFileSync(process.execPath, [join(root, step.script), ...step.args], { cwd: root, stdio: 'pipe' })
    } catch (error) {
      const detail = String(error.stderr || error.stdout || error.message || '').trim()
      console.error('ошибка: снимок перед PR не обновлён — ' + step.script)
      if (detail) console.error('   ' + detail.split('\n').slice(-3).join('\n   '))
      process.exit(1)
    }
    for (const file of step.files) {
      if (!existsSync(join(root, file))) continue
      try { if (gitRaw('-C', root, 'status', '--porcelain', '--', file).trim()) changed.add(file) } catch { /* нет файла */ }
    }
  }
  for (const line of String(gitRaw('-C', root, 'status', '--porcelain', '--untracked-files=no')).split('\n').filter(Boolean)) {
    const file = line.slice(3).trim()
    if (file) changed.add(file)
  }
  if (!changed.size) return false
  const files = [...changed]
  try {
    gitRaw('-C', root, 'add', '--', ...files)
    gitRaw('-C', root, 'commit', '-m', 'chore: refresh snapshots before PR', '--', ...files)
    gitRaw('-C', root, 'push', '-u', 'origin', currentBranch)
    console.log('   снимки перед PR обновлены и запушены: ' + files.join(', '))
  } catch (error) {
    const detail = String(error.stdout || error.stderr || '')
    console.error('ошибка: не удалось закоммитить/запушить снимки перед PR')
    if (detail.trim()) console.error(detail.trim().split('\n').slice(-4).join('\n'))
    process.exit(1)
  }
  return true
}
function refreshSnapshotsAfterRebase() {
  const changed = new Set()
  for (const step of SNAPSHOT_STEPS) {
    if (!existsSync(join(root, step.script))) continue
    const check = spawnSync(process.execPath, [join(root, step.script), '--check'], { cwd: root, stdio: 'pipe' })
    if (check.status === 0) continue
    try {
      execFileSync(process.execPath, [join(root, step.script), ...step.args], { cwd: root, stdio: 'pipe' })
    } catch (error) {
      const detail = String(error.stderr || error.stdout || error.message || '').trim()
      console.error('ошибка: снимок после rebase не обновлён — ' + step.script)
      if (detail) console.error('   ' + detail.split('\n').slice(-3).join('\n   '))
      process.exit(1)
    }
    for (const file of step.files) {
      if (!existsSync(join(root, file))) continue
      try {
        if (gitRaw('-C', root, 'status', '--porcelain', '--', file).trim()) changed.add(file)
      } catch { /* файл не в индексе — не наш снимок */ }
    }
  }
  if (!changed.size) {
    console.log('   снимки после rebase свежие')
    return false
  }
  const files = [...changed]
  try {
    gitRaw('-C', root, 'add', '--', ...files)
    gitRaw('-C', root, 'commit', '-m', 'chore: refresh snapshots after rebase', '--', ...files)
    console.log('   снимки после rebase обновлены: ' + files.join(', '))
  } catch (error) {
    const detail = String(error.stdout || error.stderr || '')
    console.error('ошибка: не удалось закоммитить снимки после rebase')
    if (detail.trim()) console.error(detail.trim().split('\n').slice(-4).join('\n'))
    process.exit(1)
  }
  return true
}
const SNAPSHOT_FILES = new Set(SNAPSHOT_STEPS.flatMap((step) => step.files))
/** Разрешить конфликт rebase только на сгенерированных снимках: взять базу и пересобрать после rebase. */
function rebaseSnapshotConflict(initialFiles) {
  let files = initialFiles
  for (let i = 0; i < 10; i++) {
    if (!files.length) return true
    if (!files.every((file) => SNAPSHOT_FILES.has(file))) return false
    for (const file of files) {
      try { gitRaw('-C', root, 'checkout', '--ours', '--', file) } catch { try { gitRaw('-C', root, 'rm', '-f', '--', file) } catch { /* нет файла */ } }
      try { gitRaw('-C', root, 'add', '--', file) } catch { /* нет файла */ }
    }
    try {
      execFileSync('git', ['-C', root, 'rebase', '--continue'], { env: { ...process.env, GIT_EDITOR: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      const next = conflictedFiles()
      if (next.length) { files = next; continue }
      return false
    }
    files = conflictedFiles()
  }
  return !files.length
}
function rebaseOnBase(prState = null) {
  console.log('== update: ' + branch + ' на ' + base)
  try {
    gitRaw('fetch', '--quiet', 'origin')
  } catch {
    fail('git fetch origin не удался — проверьте сеть/ключ')
  }
  // Состояние PR знает GitHub (`mergeable_state: behind` — база ушла вперёд,
  // `clean`/`unstable` — база на месте); для остальных состояний (dirty,
  // draft, blocked, unknown) решаем по ancestry, как без API.
  const fresh = { clean: true, unstable: true }
  const known = prState === 'behind' || Boolean(fresh[prState])
  if (prState) {
    console.log('   mergeable_state: ' + prState + (known ? '' : ' — решаю по ancestry'))
  }
  const behind = known ? prState === 'behind' : !isAncestor('origin/' + base, 'HEAD')
  if (!behind) {
    console.log('   база свежая — rebase не нужен')
    return false
  }
  const headBefore = git('rev-parse', 'HEAD')
  let output = ''
  try {
    output = gitRaw('rebase', 'origin/' + base)
    console.log('   rebase прошёл')
  } catch (error) {
    const files = conflictedFiles()
    const detail = String(error.stdout || '') + String(error.stderr || '')
    if (files.length && files.every((file) => SNAPSHOT_FILES.has(file)) && rebaseSnapshotConflict(files)) {
      console.log('   конфликт снимков после rebase разрешён: ' + files.join(', '))
    } else {
      try { gitRaw('rebase', '--abort') } catch { /* уже не в rebase */ }
      console.error('конфликт rebase — ничего не запушено и не смержено; файлы:')
      for (const file of files.length ? files : ['(файлы не удалось получить — см. вывод git)']) {
        console.error('   ' + file)
      }
      if (detail.trim()) console.error(detail.trim().split('\n').slice(-8).join('\n'))
      process.exit(1)
    }
  }
  if (git('rev-parse', 'HEAD') === headBefore) {
    console.log('   rebase не изменил голову — push не нужен')
    return false
  }
  refreshSnapshotsAfterRebase()
  try {
    gitRaw('push', '--force-with-lease', 'origin', branch)
    console.log('   push --force-with-lease: ok')
  } catch (error) {
    const detail = String(error.stdout || '') + String(error.stderr || '')
    console.error('push --force-with-lease не удался — ветка на origin изменилась?')
    if (detail.trim()) console.error(detail.trim().split('\n').slice(-6).join('\n'))
    process.exit(1)
  }
  return true
}

function isAncestor(ref, head) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ref, head], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

async function waitChecks(sha, { autoUpdate = false } = {}) {
  const limit = Number(opt('--timeout', '1200')) // секунды
  // Интервал опроса: в фикстурах — миллисекунды, иначе 15 с.
  const poll = Number(process.env.GH_PR_POLL_MS)
  const step = Number.isFinite(poll) && poll > 0 ? poll : 15000
  const started = Date.now()
  let last = ''
  let rebaseTried = false
  while (Date.now() - started < limit * 1000) {
    const res = await api(`/repos/${owner}/${repo}/commits/${sha}/check-runs?per_page=100`)
    const runs = res.json && Array.isArray(res.json.check_runs) ? res.json.check_runs : []
    const pending = runs.filter((run) => run.status !== 'completed')
    const bad = runs.filter((run) => ['failure', 'timed_out', 'cancelled', 'action_required']
      .includes(run.conclusion))
    const line = runs.length
      ? `${runs.length - pending.length}/${runs.length} проверок готово`
      : 'проверок пока нет'
    if (line !== last) { console.log('   ' + line); last = line }
    // Авто-мерж не обновляет ветку сам: при `behind` делаем rebase+push один раз
    // и продолжаем ждать (долг 13.12).
    if (autoUpdate && !rebaseTried && ownerRepo && token) {
      rebaseTried = true
      try {
        const list = await api(`/repos/${owner}/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)
        const pr = Array.isArray(list.json) ? list.json[0] : null
        if (pr && pr.mergeable_state === 'behind') {
          const moved = rebaseOnBase('behind')
          if (moved) {
            sha = git('rev-parse', 'HEAD')
            console.log('   ветка обновлена, жду проверки нового коммита')
            await new Promise((resolve) => setTimeout(resolve, step))
            continue
          }
        }
      } catch (e) {
        console.log('   обновление ветки: ' + e.message)
      }
    }
    if (runs.length && !pending.length) {
      if (bad.length) {
        console.error('проверки красные: ' + bad.map((run) => run.name + ' (' + run.conclusion + ')').join(', '))
        return 1
      }
      console.log('проверки зелёные')
      return 0
    }
    await new Promise((resolve) => setTimeout(resolve, step))
  }
  console.error('проверки не завершились за ' + limit + ' с (--timeout)')
  return 1
}

async function updateFlow() {
  const localShaBefore = git('rev-parse', 'HEAD')
  const remoteSha = (gitRaw('ls-remote', 'origin', 'refs/heads/' + branch).toString().split('\t')[0] || '').trim()
  if (!remoteSha) fail('ветка не запушена: git push -u origin ' + branch)
  if (remoteSha !== localShaBefore) fail('origin/' + branch + ' не совпадает с локальным HEAD — сначала push')
  // Состояние PR читаем до rebase: по нему и решаем, нужен ли он.
  const lookedUp = token && ownerRepo ? await findOpenPrSafe() : null
  const pr = lookedUp && lookedUp.ok ? lookedUp.pr : null
  rebaseOnBase(pr ? pr.mergeable_state : null)
  if (!ownerRepo) {
    console.log('origin не GitHub: rebase и push сделаны, авто-мерж не трогал')
  } else if (!token) {
    console.log('токена нет: авто-мерж не включён — проверьте PR вручную')
  } else if (lookedUp && !lookedUp.ok) {
    console.log('не смог прочитать открытый PR (API): ' + lookedUp.error.message +
      ' — авто-мерж не включён, проверьте вручную')
  } else if (!pr) {
    console.log('открытого PR на ветке нет — сначала node scripts/gh-pr.mjs')
  } else {
    console.log('PR #' + pr.number + ': ' + pr.html_url)
    await syncBypassMarkers(pr)
    await enableAutoMerge(pr)
  }

  if (!has('--wait')) return 0
  const head = git('rev-parse', 'HEAD')
  return waitChecks(head, { autoUpdate: true })
}

// --- обычный путь: создать PR ---------------------------------------------

async function createFlow() {
  if (!ownerRepo) fail('не разобрал origin: ' + remote)
  // Автоснимки до гейтов: только на чистом дереве (чужие правки не коммитим).
  syncSnapshotsBeforePr()
  // Снимок грязного дерева — ДО пересборки индекса: иначе active.md, который gh-pr
  // сам переписывает, делает дерево «грязным» и гейт краснел бы всегда.
  const treeDirty = git('status', '--porcelain', '--untracked-files=no').trim()
  if (!(await guardClosedPr())) process.exit(1)
  if (!(await guardSessionGuards())) process.exit(1)
  if (!(await guardPrLimit())) process.exit(1)
  if (!guardDispatcherWip()) process.exit(1)
  // Индекс сессий уже пересобран выше — теперь пять шагов `pr-ready` (S-2026-12-0092).
  if (!guardPreflight(treeDirty)) process.exit(1)
  // Заявки соседей — сигнал, а не запрет: сессия видит, что трогает чужое,
  // и решает договориться или сузить дифф (docs/session-coordination.md).
  warnClaims()
  if (!guardPortal()) process.exit(1)
  if (!token) {
    console.log('токена нет: ' + tokenFile)
    console.log('ссылка для PR: https://github.com/' + owner + '/' + repo +
      '/compare/main...' + encodeURIComponent(branch) + '?expand=1')
    return 0
  }

  const localSha = git('rev-parse', 'HEAD')
  const remoteSha = (git('ls-remote', 'origin', 'refs/heads/' + branch).split('\t')[0]) || ''
  if (!remoteSha) fail('ветка не запушена: git push -u origin ' + branch)
  if (remoteSha !== localSha) fail('origin/' + branch + ' не совпадает с локальным HEAD — сначала push')

  // Обход гейта стражей — одной строкой-маркером в теле: CI читает только тело PR
  // и флаг в workflow не получает (долг 12.12). Причина при этом остаётся видимой.
  let body = opt('--body',
    'Refs #\n\nСоздано `scripts/gh-pr.mjs`. Проверки — в CI; откат — revert squash-коммита.')
  const bypassReason = flagValue('--allow-no-guards') || flagValue('--multi-branch')
  if (bypassReason) body = withBypassMarker(body, bypassReason)
  // Метка сессии: по ней считается лимит двух открытых PR (S-2026-12-0096).
  body = withSessionMarker(body, process.env.DSH_SESSION_ID || '')
  if (flagValue('--allow-no-portal') && !/^\s*portal-bypass:/mi.test(body)) {
    body = body.replace(/\s+$/, '') + '\n\nportal-bypass: ' + flagValue('--allow-no-portal') + '\n'
  }

  let pr = null
  const created = await api(`/repos/${owner}/${repo}/pulls`, {
    method: 'POST',
    body: JSON.stringify({ title, head: branch, base, body, draft: has('--draft') }),
  })
  if (created.status === 201) {
    pr = created.json
  } else if (created.status === 422 && /already exists/i.test(created.text)) {
    const list = await api(`/repos/${owner}/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)
    pr = Array.isArray(list.json) ? list.json[0] : null
  }
  if (!pr) fail('GitHub ответил ' + created.status + ': ' + (created.json?.message || created.text.slice(0, 200)))

  console.log('PR #' + pr.number + ': ' + pr.html_url)
  await enableAutoMerge(pr)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = has('--update') ? await updateFlow() : await createFlow()
  process.exit(code)
}
