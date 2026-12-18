#!/usr/bin/env node
// Ежедневный аудит порядка в GitHub: защита main, ruleset, настройки мержа,
// открытые PR, ветки без PR, состояние /workspace и проверки последнего коммита.
//
//   node scripts/github-audit.mjs        # отчёт в stdout, код 2 при ошибках
//   node scripts/github-audit.mjs --tg   # плюс отчёт в Telegram, алерт при ошибках
//
// Токен: secrets/gh-token (gitignored, 600) — значение не печатается.
// Куда писать в Telegram: docs/github/notify.json; токен бота — /run/secrets/tgbridge.env.
// Правила и что означает каждая проверка — docs/github-rules.md, раздел «Ежедневный аудит».
//
// Без зависимостей: только https://api.github.com, git и Bash-скрипт секретов.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { extractIds, semverCompare } from './lib/claims.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ARGS = new Set(process.argv.slice(2))
const TO_TG = ARGS.has('--tg')

const OWNER = 'vdovets'
const REPO = 'Stratum'
const API = `https://api.github.com/repos/${OWNER}/${REPO}`
const PRIMARY = 'main'
const REQUIRED = ['verify', 'plugins', 'static', 'secrets', 'title', 'links', 'build', 'versions']
// Осознанно припарковано решением владельца 2026-12-06: не считаем «веткой без PR».
const PARKED = ['feat/crypto-collector']
const STALE_HOURS = 48
// Открытый PR без движения дольше этого — висящий (#109 висел с 06.12, GH-06 его не видел).
const STALE_PR_HOURS = 36
// Порог деревьев: 3–4 сессии + журнал + запас к собранию.
const MAX_TREES = 6
// docs, chore и journal — ветки, которые мержатся без владельца.
const AUTO_TYPES = /^(docs|chore|journal)\//


// --- чистые правила GH-10 (тесты — scripts/github-audit.test.mjs) --------------

/** Версия релиза из CHANGELOG: первая строка `## [x.y.z]` или `## x.y.z`. */
export function parseChangelogVersion(text) {
  const match = /^##\s*\[?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/m.exec(String(text || ''))
  return match ? match[1] : null
}

/**
 * Дубли чисел среди открытых PR: одна версия у двух PR или один новый T-ID.
 * `pulls`: [{ number, version?, ids? }]. Отдаёт готовые строки для отчёта.
 */
export function duplicateClaims({ mainVersion = null, mainIds = [], pulls = [] } = {}) {
  const versions = new Map()
  const ids = new Map()
  const base = new Set(mainIds)
  for (const pull of pulls) {
    if (pull.version && (!mainVersion || semverCompare(pull.version, mainVersion) > 0)) {
      const list = versions.get(String(pull.version)) || []
      list.push(`#${pull.number}`)
      versions.set(String(pull.version), list)
    }
    for (const id of pull.ids || []) {
      if (base.has(id)) continue
      const list = ids.get(id) || []
      list.push(`#${pull.number}`)
      ids.set(id, list)
    }
  }
  const problems = []
  for (const [version, list] of [...versions].sort()) {
    if (list.length > 1) problems.push(`версия ${version} у ${list.join(', ')}`)
  }
  for (const [id, list] of [...ids].sort()) {
    if (list.length > 1) problems.push(`${id} у ${list.join(', ')}`)
  }
  return problems
}

/** GH-11: behind дольше 1 ч и PR без движения дольше 24 ч — строки для отчёта. */
export function movementProblems(pulls = [], nowMs = Date.now(),
  { behindHours = 1, staleHours = 24 } = {}) {
  const problems = []
  for (const pull of pulls) {
    const when = pull.updated_at || pull.created_at
    if (!when) continue
    const age = (nowMs - new Date(when).getTime()) / 3600000
    if (pull.auto_merge && pull.mergeable_state === 'behind' && age > behindHours) {
      problems.push(`#${pull.number} behind ${Math.floor(age)} ч`)
    } else if (age > staleHours) {
      problems.push(`#${pull.number} без движения ${Math.floor(age / 24)} дн`)
    }
  }
  return problems
}

/** GH-08: зелёные проверки, ожидание в пределах grace или настоящая проблема. */
export function checksVerdict(runs = [], missing = [], ageMinutes = 0, grace = 15) {
  if (!runs.length) return { ok: false, text: 'проверки main не читаются (нет токена?)' }
  const failed = runs.filter((run) => run.status === 'completed'
    && !['success', 'skipped', 'neutral'].includes(run.conclusion))
  if (failed.length) {
    return { ok: false, text: 'main: ' + failed.map((run) => run.name + ':' + run.conclusion).join(', ') }
  }
  const pending = runs.filter((run) => run.status !== 'completed')
  if (pending.length) {
    if (ageMinutes <= grace) {
      return { ok: true, text: `проверки идут: ${pending.length} в работе, ` +
        `${Math.round(ageMinutes)} мин после коммита` }
    }
    return { ok: false, text: `проверки висят > ${grace} мин: ` +
      pending.map((run) => run.name).join(', ') }
  }
  if (missing.length) return { ok: false, text: 'main: нет проверок ' + missing.join(', ') }
  return { ok: true, text: 'main: все проверки зелёные' }
}

/** Версии, для которых нет тега `tgbridge-vX.Y.Z`: [{version, source}]. */
export function releaseTagProblems({ packageVersion = null, changelogVersion = null, tags = [] } = {}) {
  const problems = []
  const seen = new Set()
  for (const [source, version] of [['package.json', packageVersion], ['CHANGELOG', changelogVersion]]) {
    if (!version || seen.has(version)) continue
    seen.add(version)
    const tag = `tgbridge-v${version}`
    if (!tags.includes(tag)) problems.push({ version, source, tag })
  }
  return problems
}
// Токен ищется в основном дереве: в worktree каталога secrets нет.
function mainTree() {
  try {
    const common = execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return dirname(common)
  } catch {
    return ROOT
  }
}
// Проверки /workspace смотрим по основному дереву, а не по текущему worktree.
const MAIN = mainTree()
const tokenFile = join(MAIN, 'secrets', 'gh-token')
const TOKEN = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''
async function api(path) {
  const res = await fetch(API + path, {
    headers: {
      accept: 'application/vnd.github+json',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
  })
  const body = res.status === 204 ? null : await res.json().catch(() => null)
  return { status: res.status, body }
}

function git(...args) {
  return execFileSync('git', ['-C', MAIN, ...args], { encoding: 'utf8' }).trim()
}

const checks = []
function record(id, ok, text, level = 'error') {
  checks.push({ id, ok, text, level })
}
const line = (c) => `${c.ok ? '✅' : (c.level === 'warn' ? '⚠️' : '❌')} ${c.id} — ${c.text}`

async function checkRepo() {
  const { status, body: r } = await api('')
  if (status !== 200) {
    record('GH-01', false, `API репозитория ответил ${status} — токен или доступ`)
    return
  }
  record('GH-01', r.private === false && r.default_branch === PRIMARY,
    r.private
      ? `репозиторий private, default ${r.default_branch}: на Free rulesets выключены, защита пропала`
      : `репозиторий public, default ${r.default_branch}`)
}

async function checkProtection() {
  const { status, body: b } = await api(`/branches/${PRIMARY}`)
  record('GH-02', status === 200 && b.protected === true,
    status !== 200 ? `branches/${PRIMARY}: ${status}` : `branches/${PRIMARY} → protected:${b.protected}`)
}

async function checkRuleset() {
  const { status, body: sets } = await api('/rulesets')
  if (status !== 200 || !Array.isArray(sets)) {
    record('GH-03', false, `rulesets: ${status} — на private их не бывает`)
    return
  }
  const rs = sets.find((x) => x.name === PRIMARY)
  if (!rs) {
    record('GH-03', false, 'ruleset main не найден')
    return
  }
  const { body: d } = await api(`/rulesets/${rs.id}`)
  const types = new Map(((d && d.rules) || []).map((x) => [x.type, x.parameters || {}]))
  const pr = types.get('pull_request') || {}
  const checksRule = types.get('required_status_checks') || {}
  const contexts = (checksRule.required_status_checks || []).map((x) => x.context)
  const missing = REQUIRED.filter((c) => !contexts.includes(c))
  const ok = d.enforcement === 'active'
    && (d.bypass_actors || []).length === 0
    && ['deletion', 'non_fast_forward', 'required_linear_history', 'pull_request', 'required_status_checks'].every((t) => types.has(t))
    && (pr.allowed_merge_methods || []).join(',') === 'squash'
    && pr.required_review_thread_resolution === true
    && checksRule.strict_required_status_checks_policy === true
    && missing.length === 0
  const why = []
  if (d.enforcement !== 'active') why.push(`enforcement ${d.enforcement}`)
  if ((d.bypass_actors || []).length) why.push(`bypass ${d.bypass_actors.length}`)
  for (const t of ['deletion', 'non_fast_forward', 'required_linear_history', 'pull_request', 'required_status_checks']) {
    if (!types.has(t)) why.push(`нет правила ${t}`)
  }
  if ((pr.allowed_merge_methods || []).join(',') !== 'squash') why.push('разрешён не только squash')
  if (pr.required_review_thread_resolution !== true) why.push('нет resolution обсуждений')
  if (checksRule.strict_required_status_checks_policy !== true) why.push('ветка не обязана быть впереди')
  if (missing.length) why.push(`нет проверок: ${missing.join(', ')}`)
  record('GH-03', ok, ok
    ? `ruleset ${rs.id}: active, bypass 0, squash, ${contexts.length} проверок`
    : `ruleset ${rs.id}: ${why.join('; ')}`)
}

async function checkSettings() {
  const { body: r } = await api('')
  const ok = r.allow_squash_merge === true
    && r.allow_merge_commit === false
    && r.allow_rebase_merge === false
    && r.delete_branch_on_merge === true
    && r.allow_auto_merge === true
  record('GH-04', ok, ok
    ? 'мерж: только squash, авто-мерж и автоудаление head включены'
    : `настройки мержа: squash ${r.allow_squash_merge}, merge ${r.allow_merge_commit}, rebase ${r.allow_rebase_merge}, delete head ${r.delete_branch_on_merge}, auto-merge ${r.allow_auto_merge}`)
}

async function checkPulls() {
  const { body: prs } = await api('/pulls?state=open&per_page=100')
  const list = Array.isArray(prs) ? prs : []
  const bad = []
  for (const p of list) {
    if (p.mergeable_state === 'dirty') bad.push(`#${p.number} конфликт`)
    else if (!/^(feat|fix|docs|chore|test|refactor|perf|build|ci|revert|ops)(\([a-z0-9._/-]+\))?!?: .{3,}$/.test(p.title)) {
      bad.push(`#${p.number} заголовок не Conventional Commit`)
    } else if (AUTO_TYPES.test(p.head.ref) && !p.auto_merge) {
      bad.push(`#${p.number} без авто-мержа`)
    }
  }
  record('GH-05', bad.length === 0, bad.length
    ? `открытые PR: ${bad.join('; ')}`
    : `открытых PR ${list.length}, конфликтов и кривых заголовков нет`, 'warn')
}

async function checkBranches(openPrs) {
  const { body: branches } = await api('/branches?per_page=100')
  const list = Array.isArray(branches) ? branches : []
  const withPr = new Set(openPrs.map((p) => p.head.ref))
  const stale = []
  let total = 0
  for (const b of list) {
    if (b.name === PRIMARY || PARKED.includes(b.name)) continue
    total += 1
    if (withPr.has(b.name)) continue
    const { body: c } = await api(`/commits/${b.commit.sha}`)
    const when = c && c.commit && c.commit.author && c.commit.author.date
    const age = when ? (Date.now() - new Date(when).getTime()) / 3600000 : 0
    if (age > STALE_HOURS) stale.push(`${b.name} (${Math.floor(age / 24)} дн)`)
  }
  const problems = stale
  record('GH-06', problems.length === 0, problems.length
    ? `без PR старше ${STALE_HOURS} ч: ${problems.join(', ')}`
    : `ветки: ${total} рабочих, без PR старше ${STALE_HOURS} ч нет`, 'warn')
}

async function checkLocal() {
  const problems = []
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch !== PRIMARY) problems.push(`/workspace на ${branch}`)
  if (git('status', '--porcelain')) problems.push('в /workspace есть незакоммиченное')
  // rev-list --left-right origin/main...HEAD: слева — позади (в origin), справа — впереди (свои)
  const [behind, ahead] = git('rev-list', '--left-right', '--count', `origin/${PRIMARY}...HEAD`).split(/\s+/).map(Number)
  if (ahead || behind) problems.push(`расхождение с origin/${PRIMARY}: впереди ${ahead}, позади ${behind}`)
  const trees = git('worktree', 'list').split('\n').filter(Boolean)
  if (trees.length - 1 > MAX_TREES) problems.push(`рабочих деревьев ${trees.length - 1} (порог ${MAX_TREES})`)
  record('GH-07', problems.length === 0, problems.length ? problems.join('; ') : `workspace: main, чисто, 0/0, деревьев ${trees.length - 1}`, 'warn')

  const { body: runs } = await api(`/commits/${PRIMARY}/check-runs`)
  const list = (runs && runs.check_runs) || []
  const missing = REQUIRED.filter((c) => !list.some((r) => r.name === c))
  // Мягкий режим G-06: пока проверки идут (≤ 15 мин после коммита), это не ошибка.
  const headSeconds = Number(git('show', '-s', '--format=%ct', 'HEAD')) || 0
  const ageMinutes = headSeconds ? (Date.now() - headSeconds * 1000) / 60000 : 0
  const verdict = checksVerdict(list, missing, ageMinutes)
  record('GH-08', verdict.ok, verdict.text)
}

function checkSecrets() {
  let ok = true
  let out = 'чисто'
  try {
    execFileSync('bash', [join(ROOT, 'scripts', 'check-secrets.sh'), '--all'], { encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    ok = false
    out = String(e.stdout || e.stderr || '').trim().split('\n').slice(-3).join('; ')
  }
  record('GH-09', ok, ok ? 'секреты: чисто (check-secrets --all)' : `секреты: ${out}`)
}

async function checkRelease(openPrs) {
  let packageVersion = null
  let changelogVersion = null
  try {
    packageVersion = JSON.parse(readFileSync(join(MAIN, 'projects', 'tgbridge', 'package.json'), 'utf8')).version
  } catch { /* проекта нет — версия из CHANGELOG */ }
  try {
    changelogVersion = parseChangelogVersion(readFileSync(join(MAIN, 'projects', 'tgbridge', 'CHANGELOG.md'), 'utf8'))
  } catch { /* CHANGELOG нет — только package.json */ }
  if (!packageVersion && !changelogVersion) {
    record('GH-10', true, 'версия tgbridge не читается — пропущено', 'warn')
    return
  }

  const tags = []
  for (const version of new Set([packageVersion, changelogVersion].filter(Boolean))) {
    const tag = `tgbridge-v${version}`
    const { status } = await api(`/git/ref/tags/${tag}`)
    if (status === 200) tags.push(tag)
  }
  const problems = releaseTagProblems({ packageVersion, changelogVersion, tags })
    .map((item) => `нет тега ${item.tag} для ${item.version} из ${item.source}`)

  let mainIds = []
  try {
    mainIds = extractIds(readFileSync(join(MAIN, 'journal', 'test-plan.json'), 'utf8'))
  } catch { /* плана нет — сравнивать не с чем */ }
  const pulls = []
  for (const pr of openPrs) {
    const sha = pr && pr.head ? pr.head.sha : null
    if (!sha) continue
    const row = { number: pr.number }
    try {
      const { status, body } = await api(`/contents/projects/tgbridge/package.json?ref=${sha}`)
      if (status === 200 && body && body.content) {
        row.version = String(JSON.parse(Buffer.from(body.content, 'base64').toString()).version)
      }
    } catch { /* нет файла в PR — не претензия */ }
    try {
      const { status, body } = await api(`/contents/journal/test-plan.json?ref=${sha}`)
      if (status === 200 && body && body.content) {
        row.ids = extractIds(Buffer.from(body.content, 'base64').toString())
      }
    } catch { /* нет плана в PR — не претензия */ }
    if (row.version || row.ids) pulls.push(row)
  }
  problems.push(...duplicateClaims({ mainVersion: packageVersion, mainIds, pulls }))

  record('GH-10', problems.length === 0, problems.length
    ? `теги/претензии: ${problems.join('; ')}`
    : `тег ${packageVersion ? 'tgbridge-v' + packageVersion : '—'} на месте; дублей версий/T-ID нет`, 'warn')
}

async function tgSend(thread, text) {
  const env = readFileSync('/run/secrets/tgbridge.env', 'utf8')
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!token) return 'нет BOT_TOKEN'
  const confPath = join(ROOT, 'docs', 'github', 'notify.json')
  if (!existsSync(confPath)) return 'нет docs/github/notify.json'
  const conf = JSON.parse(readFileSync(confPath, 'utf8'))
  const threadId = thread === 'alert' ? conf.alertsThread : conf.reportThread
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: conf.chat,
      message_thread_id: threadId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
  })
  return res.ok ? 'ok' : `Telegram ответил ${res.status}`
}
function checkMovement(openPrs) {
  const problems = movementProblems(openPrs)
  record('GH-11', problems.length === 0, problems.length
    ? `движение: ${problems.join('; ')}`
    : 'behind > 1 ч и PR без движения > 24 ч нет', 'warn')
}

async function main() {
  await checkRepo()
  await checkProtection()
  await checkRuleset()
  await checkSettings()
  const { body: prs } = await api('/pulls?state=open&per_page=100')
  const openPrs = Array.isArray(prs) ? prs : []
  await checkPulls()
  await checkBranches(openPrs)
  await checkLocal()
  checkSecrets()
  await checkRelease(openPrs)
  checkMovement(openPrs)
  const errors = checks.filter((c) => !c.ok && c.level !== 'warn')
  const warns = checks.filter((c) => !c.ok && c.level === 'warn')
  const head = errors.length
    ? `Аудит GitHub: ${errors.length} ошибк(и)${warns.length ? `, ${warns.length} предупр.` : ''}`
    : warns.length
      ? `Аудит GitHub: порядок в целом есть, предупреждений ${warns.length}`
      : `Аудит GitHub: ${checks.length}/${checks.length} — порядок на месте`
  const text = [head, ...checks.map(line)].join('\n')

  console.log(text)
  if (errors.length) console.log(`\nсмотри: docs/github-rules.md · откат/починка по номеру проверки`)

  if (TO_TG) {
    const sent = await tgSend('report', text)
    console.log(`Telegram: ${sent}`)
    if (errors.length) {
      const alert = `⚠️ ${head}\n${errors.map(line).join('\n')}\n\nПравила: docs/github-rules.md`
      console.log(`алерт: ${await tgSend('alert', alert)}`)
    }
  }
  process.exit(errors.length ? 2 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('аудит упал:', e && e.message ? e.message : e)
    process.exit(1)
  })
}
