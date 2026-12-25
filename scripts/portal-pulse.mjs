#!/usr/bin/env node
// portal-pulse — ежедневный пульс портала без ИИ: жив ли прод, собирается ли портал,
// нет ли новых мёртвых ссылок и не устарел ли глубокий прогон. Норма — тишина
// (только state.json с пульсом обновляется и уходит PR); проблема — письмо
// [CORE-ALERT] на alert@stratum.is и строка P2 в inbox/duty/ledger.md.
//   node scripts/portal-pulse.mjs --dry   # только проверки и отчёт, без PR/письма
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const STATE = join('docs', 'recon', 'loop', 'state.json')
const REGISTRY = join('docs', 'portal', 'registry.json')
const BASE = process.env.PORTAL_BASE || 'https://core.offlinenet.io'
const DEEP_MAX_DAYS = 8
const HOST = process.env.HOST || 'agent@82.23.177.216'
const PORT = process.env.PORT || '2222'
const KEY = process.env.KEY || (existsSync(join(ROOT, 'ops/ssh/id_ed25519_stratum')) ? join(ROOT, 'ops/ssh/id_ed25519_stratum') : '/workspace/ops/ssh/id_ed25519_stratum')
const KNOWN = process.env.KNOWN || (existsSync(join(ROOT, 'ops/ssh/known_hosts')) ? join(ROOT, 'ops/ssh/known_hosts') : '/workspace/ops/ssh/known_hosts')

export function mskNow(now = new Date()) {
  return new Date(now.getTime() + 3 * 3600 * 1000).toISOString().slice(0, 19) + '+03:00'
}
/** Обновление пульса в state.json: last=now, next=+24ч; остальное не трогаем. */
export function pulseState(state, nowIso) {
  const next = new Date(new Date(nowIso).getTime() + 24 * 3600 * 1000 + 3 * 3600 * 1000).toISOString().slice(0, 19) + '+03:00'
  return { ...state, pulse: { ...(state.pulse || {}), last: nowIso, next, interval_hours: state.pulse?.interval_hours || 24 } }
}
export function deepAgeDays(lastRunIso, now = new Date()) {
  const t = new Date(lastRunIso).getTime()
  if (!Number.isFinite(t)) return null
  return Math.floor((now.getTime() - t) / 86400000)
}

const PULSE_DEBT_RE = /^(-\s*\[\s\]\s+P2\.\s+)(\d{4}-\d{2}-\d{2})(:\s*пульс портала —\s*)(.*?)(\s*—\s*\/var\/log\/reglament-portal-pulse\.log)\s*$/

/** Ключ проблемы без меняющихся чисел возраста (9/10/11) — чтобы не плодить дубли. */
export function pulseProblemKey(text) {
  return String(text || '').replace(/\d+/g, 'N').replace(/\s+/g, ' ').trim()
}

/**
 * Идемпотентный upsert долга пульса: та же проблема (по ключу) обновляет дату и
 * текст существующей строки, лишние дубли той же проблемы удаляются.
 */
export function upsertPortalPulseDebt(text, today, problem) {
  const body = String(problem).slice(0, 160).replace(/\s+/g, ' ').trim()
  const key = pulseProblemKey(body)
  const lines = String(text || '').split(/\r?\n/)
  const tailBlank = lines.length > 0 && lines[lines.length - 1] === ''
  const out = []
  let found = false
  for (const line of lines) {
    const m = PULSE_DEBT_RE.exec(line)
    if (m && pulseProblemKey(m[4]) === key) {
      if (!found) {
        out.push(`${m[1]}${today}${m[3]}${body}${m[5]}`)
        found = true
      }
      continue
    }
    out.push(line)
  }
  if (!found) {
    const row = `- [ ] P2. ${today}: пульс портала — ${body} — /var/log/reglament-portal-pulse.log`
    if (tailBlank) out.splice(out.length - 1, 0, row)
    else out.push(row)
  }
  if (tailBlank && out[out.length - 1] !== '') out.push('')
  return out.join('\n')
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...opts })
  return { status: res.status, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
}
function ssh(command) {
  return run('ssh', ['-p', PORT, '-i', KEY, '-o', 'UserKnownHostsFile=' + KNOWN, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', HOST, command])
}

async function main() {
  const dry = process.argv.includes('--dry')
  const problems = []
  const notes = []
  // 1. живой ответ прода
  try {
    const res = await fetch(BASE, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
    if (![200, 401].includes(res.status)) problems.push(`прод отвечает ${res.status} (ожидается 200/401)`)
    else notes.push(`прод: ${res.status}`)
  } catch (e) {
    problems.push('прод не отвечает: ' + (e && e.message ? e.message.slice(0, 80) : e))
  }
  // короткое дерево от origin/main
  const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10)
  const wt = join(ROOT, '.worktrees', `pulse-${today}`)
  const branch = `docs/pulse-${today}`
  if (existsSync(wt)) { console.log(`дерево ${wt} уже есть — пропуск`); return 0 }
  run('git', ['-C', ROOT, 'fetch', '-q', 'origin', '--prune'])
  const add = run('git', ['-C', ROOT, 'worktree', 'add', '-q', wt, '-b', branch, 'origin/main'])
  if (add.status !== 0) { console.error('worktree: ' + add.out.slice(0, 200)); return 1 }
  let prUrl = ''
  try {
    // 2. сборка портала на хосте (python3 только там) и число страниц = PAGES
    const registry = JSON.parse(readFileSync(join(wt, REGISTRY), 'utf8'))
    const expected = (registry.pages || []).length
    const hostWt = '/srv/stratum/volume' + wt.slice('/workspace'.length)
    const build = ssh(`cd '${hostWt}' && rm -rf /tmp/portal-pulse-out && mkdir -p /tmp/portal-pulse-out && PORTAL_OUT=/tmp/portal-pulse-out PORTAL_COMMIT=pulse python3 docs/portal/build.py 2>&1 | tail -3`)
    const m = /(\d+) pages/.exec(build.out)
    if (build.status !== 0 || !m) problems.push('сборка портала: ' + (build.out.split('\n').pop() || 'ошибка').slice(0, 160))
    else if (Number(m[1]) !== expected) problems.push(`сборка: ${m[1]} страниц, в реестре ${expected}`)
    else notes.push(`сборка: ${m[1]} страниц`)
    // 3. мёртвые ссылки
    const links = run(process.execPath, [join(wt, 'scripts', 'links-check.mjs')], { cwd: wt })
    if (links.status !== 0) problems.push('links-check: ' + (links.out.split('\n').pop() || 'ошибка').slice(0, 160))
    else notes.push('ссылки: чисто')
    // 3b. живые страницы портала внутри контейнера (в обход Access List)
    const live = run(process.execPath, [join(wt, 'scripts', 'portal-live-check.mjs'), '--internal', '--json'], { cwd: wt })
    try {
      const parsed = JSON.parse(live.out.slice(live.out.indexOf('{')))
      if (live.status !== 0 || parsed.ok === false) {
        const bad = [...(parsed.results || []), ...((parsed.internal && parsed.internal.results) || [])].filter((r) => !r.ok).map((r) => r.url + '=' + r.status).join(', ')
        problems.push('живые страницы портала: ' + (bad || 'код ' + live.status))
      } else notes.push('живые страницы: ок')
    } catch (e) {
      problems.push('живые страницы портала: ' + String(e.message || e).slice(0, 120))
    }
    // 4. возраст глубокого прогона
    const stPath = join(wt, STATE)
    const state = JSON.parse(readFileSync(stPath, 'utf8'))
    const age = deepAgeDays(state.last_run)
    if (age === null) problems.push('state.json: нет last_run')
    else if (age > DEEP_MAX_DAYS) problems.push(`глубокий прогон старше ${DEEP_MAX_DAYS} дн. (${age})`)
    else notes.push(`глубокий прогон: ${age} дн. назад`)
    // 5. state.json: pulse.last/next
    const next = pulseState(state, mskNow())
    writeFileSync(stPath, JSON.stringify(next, null, 2) + '\n')
    const status = problems.length ? `ПРОБЛЕМА: ${problems.join('; ')}` : 'пульс ок'
    console.log(status); for (const n of notes) console.log('  ' + n)
    if (dry) return 0
    if (problems.length) {
      // письмо и долг
      try {
        const { sendMail } = await import('./lib/smtp.mjs')
        await sendMail({ to: 'alert@stratum.is', subject: `[CORE-ALERT] Пульс портала: ${problems[0]}`, text: `Пульс портала ${today}\n\nПроблемы:\n- ${problems.join('\n- ')}\n\nЧто проверить: core.offlinenet.io, сборка docs/portal/build.py, links-check, docs/recon/loop/state.json.\n` })
        console.log('письмо [CORE-ALERT] ушло на alert@stratum.is')
      } catch (e) { console.error('письмо не ушло: ' + e.message) }
      try {
        const lp = join(ROOT, 'inbox', 'duty', 'ledger.md'); mkdirSync(dirname(lp), { recursive: true })
        const prev = existsSync(lp) ? readFileSync(lp, 'utf8') : ''
        writeFileSync(lp, upsertPortalPulseDebt(prev, today, problems.join('; ').slice(0, 160)))
      } catch (e) { console.error('долг не записан: ' + e.message) }
    }
    // карточка сессии для pre-commit хука и preflight (автоматическая ветка, не активная)
    const cardRel = `docs/sessions/${today}-portal-pulse.md`
    writeFileSync(join(wt, cardRel), [
      '---',
      `topic: Пульс портала — ${today}`,
      `branch: ${branch}`,
      `worktree: ${wt}`,
      'pr: —',
      'status: готово',
      'state: archived',
      `last-touched: ${today}`,
      `date: ${today}`,
      'guards: pending',
      'приёмка: 0 вопросов — автоматический пульс портала',
      'долгов заведено: 0 / в очереди: 0',
      '---',
      `# Пульс портала — ${today}`,
      '## Цель и контракт',
      'Ежедневный пульс портала: проверить state/ссылки/сборку и записать наблюдения без модели.',
      '## План',
      '- [x] Пульс выполнен скриптом.',
      'Портал: изменение только в состоянии пульса и, при проблемах, в ledger.',
      '## Сделано',
      `- Пульс: ${status}; PR создаётся автоматически.`,
      '## Сомнения',
      '- Автоматический прогон без ИИ; стражи не запускались.',
      '## Проверки',
      '- node scripts/portal-pulse.mjs — проверки и запись скриптом.',
      '## Публикация',
      'нет',
      '## Дифф',
      `${STATE}; ${cardRel}.`,
      '## Долги',
      '- нет',
      `проверено: ${today}, scripts/portal-pulse.mjs`,
      'Простыми словами: пульс портала снят автоматически, замечания записаны.',
      'Без ИИ: проверки, коммит и PR — скриптом.',
    ].join('\n') + '\n')
    // Снимки, зависящие от новой карточки/тега: без них CI red (inventory/releases).
    run(process.execPath, [join(wt, 'scripts', 'sessions-index.mjs')], { cwd: wt })
    run(process.execPath, [join(wt, 'scripts', 'releases.mjs'), '--write'], { cwd: wt })
    run(process.execPath, [join(wt, 'scripts', 'inventory.mjs'), '--write'], { cwd: wt })
    // коммит state и PR (если состояние изменилось)
    run('git', ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local', 'add', STATE, cardRel], { cwd: wt })
    const diff = run('git', ['diff', '--cached', '--quiet'], { cwd: wt })
    if (diff.status !== 0) {
      run('git', ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local', 'commit', '-q', '-m', `chore(portal): pulse ${today}`], { cwd: wt })
      run('git', ['-C', wt, 'push', '-q', '-u', 'origin', branch], { cwd: wt })
      const reason = 'регламент portal-pulse без модели: автоматическая ветка, DSH-сессии нет'
      const pr = run(process.execPath, [join(ROOT, 'scripts', 'gh-pr.mjs'), '--auto', '--title', `chore(portal): pulse ${today}`, '--allow-no-guards=' + reason, '--allow-no-preflight=' + reason, '--body', `Ежедневный пульс портала (systemd-таймер portal-pulse): ${status}. Проверки: ${notes.join('; ')}. Обход guards: ${reason}.\npreflight-bypass: ${reason}`], { cwd: wt })
      prUrl = (pr.out.split('\n').find((l) => l.includes('PR #')) || '').trim()
      console.log(prUrl || pr.out.slice(-200))
    }
    return 0
  } finally {
    if (!dry) {
      try { run('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt]); run('git', ['-C', ROOT, 'branch', '-D', branch]) } catch { /* уборка не критична */ }
    } else {
      try { run('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt]); run('git', ['-C', ROOT, 'branch', '-D', branch]) } catch { /* */ }
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((c) => { process.exitCode = c }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
