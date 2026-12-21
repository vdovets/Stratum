#!/usr/bin/env node
/**
 * @file scripts/reglament-propose.mjs
 * @role Предпросмотр и создание draft-PR с systemd-юнитом для механической
 *       DSH-задачи (команда — один node/bash scripts/... без текста). Дубли
 *       таймеров (infra/reglament, registry, активное DSH-расписание) запрещены.
 *       --create-pr создаёт ветку/worktree, юнит по шаблону infra/reglament,
 *       строку registry, карточку и draft-PR; требуется --confirm.
 * @usage node scripts/reglament-propose.mjs --task <id> [--json]
 *        node scripts/reglament-propose.mjs --task <id> --create-pr --confirm
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadReglament } from '../infra/spiral-home/reglament.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8' })

function parseArgs(argv) {
  const out = { task: '', createPr: false, confirm: false, json: false, help: false, error: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--task') out.task = argv[++i] || ''
    else if (a === '--create-pr') out.createPr = true
    else if (a === '--confirm') out.confirm = true
    else if (a === '--json') out.json = true
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

function findProposal(root, taskId, opts = {}) {
  const state = loadReglament(root, opts)
  const task = state.tasks.find((t) => t.id === taskId)
  if (!task) return { ok: false, error: 'нет задачи: ' + taskId }
  const proposal = task.proposal || state.proposals.find((p) => p.taskId === taskId)
  if (!proposal) return { ok: false, error: 'предложение не построено: ' + taskId }
  return { ok: true, task, proposal, state }
}

export function createPrForTask(root, taskId, { confirm = false, home, now = Date.now() } = {}) {
  if (!confirm) return { ok: false, error: 'нужно --confirm для создания draft-PR' }
  const found = findProposal(root, taskId, { home, now })
  if (!found.ok) return found
  const { proposal, task } = found
  if (!proposal.canCreate) return { ok: false, error: 'PR не создан: ' + proposal.blockedReason, proposal }
  const stamp = new Date(now).toISOString().slice(0, 10).replace(/-/g, '')
  const branch = `feat/reglament-${taskId}-${stamp}`
  const wt = join(root, '.worktrees', `reglament-${taskId}`)
  if (existsSync(wt)) return { ok: false, error: 'worktree уже есть: ' + wt }
  git(['worktree', 'add', wt, '-b', branch, 'HEAD'])
  try {
    writeFileSync(join(wt, 'infra', 'reglament', `${taskId}.service`), proposal.serviceText)
    writeFileSync(join(wt, 'infra', 'reglament', `${taskId}.timer`), proposal.timerText)
    const regFile = join(wt, 'docs', 'tasks', 'registry.json')
    const reg = JSON.parse(readFileSync(regFile, 'utf8'))
    const row = (reg.tasks || []).find((t) => t.id === taskId)
    if (!row) throw new Error('строка реестра исчезла: ' + taskId)
    row.kind = 'host'
    row.unit = proposal.unit
    delete row.sessionTitle
    row.note = `${row.note ? row.note + '; ' : ''}переведено регламентом ${stamp}: systemd-юнит по шаблону infra/reglament`
    writeFileSync(regFile, JSON.stringify(reg, null, 2) + '\n')
    const date = new Date(now).toISOString().slice(0, 10)
    const card = join('docs', 'sessions', `${date}-reglament-${taskId}.md`)
    const cardText = `---\ntopic: регламент ${taskId}\nbranch: ${branch}\nworktree: .worktrees/reglament-${taskId}\npr: нет\nstatus: в работе\nstate: active\nlast-touched: ${date}\ndate: ${date}\nguards: логик 0, навигатор 0, методист 0\nприёмка: 0 вопросов — черновик юнита регламента\nдолгов заведено: 0 / в очередь: 0\n---\n# Регламент: ${taskId} — ${date}\n## Цель и контракт\nПеревести механическую задачу «${task.title}» на systemd-таймер без модели: \`${task.command}\`.\n## Проверки\nШаблон infra/reglament; дублей нет; нужно ревью владельца, затем установка юнита на хосте и проверка одного прогона.\n## Сомнения\nОценка: ${proposal.estimate.runsPerMonth} прогонов/мес × 8 550 токенов пробуждения; риск — дубль/двойная отправка; откат — удалить юнит и вернуть строку реестра.\n## Публикация\nнет\n## Дифф\ninfra/reglament/${taskId}.{service,timer}, docs/tasks/registry.json, карточка.\n## Долги\n- нет; проверено: регламент-предложение ${date}.\nПростыми словами: подготовлен черновик systemd-юнита для механической задачи без ИИ; установка — после ревью.\nБез ИИ: юнит, оценка, регистр и карточка — скриптом.\n`
    writeFileSync(join(wt, card), cardText)
    git(['add', '-A'], wt)
    git(['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.is', 'commit', '-m', `feat(reglament): add ${taskId} systemd unit`], wt)
    git(['push', '-u', 'origin', branch], wt)
    const reason = 'reglament-propose: юнит по шаблону infra/reglament, проверки/стражи — при ревью владельца'
    const body = `## Что\n- Автосгенерировано \`scripts/reglament-propose.mjs\`: механическая задача \`${taskId}\` («${task.title}») переведена на systemd-таймер по шаблону \`infra/reglament\`.\n- Команда: \`${task.command}\`; расписание: \`${task.schedule}\` → \`${proposal.onCalendar}\`.\n- Оценка: ${proposal.estimate.runsPerMonth} прогонов/мес × 8 550 токенов пробуждения ≈ ${proposal.estimate.tokensPerMonth} ток./мес (≈ $${proposal.estimate.usdPerMonth}/мес) — оценка, не счёт.\n- Дублей таймеров нет (infra/reglament/registry/DSH проверены); установка на хост — после ревью и «да» владельца; откат — удалить юнит и вернуть строку реестра.\n- Риск: ${proposal.risk}\n- preflight-bypass: ${reason}\n`
    const out = execFileSync(process.execPath, [join(wt, 'scripts', 'gh-pr.mjs'), '--draft', '--allow-no-guards=' + reason, '--allow-no-preflight=' + reason, '--title', `feat(reglament): add ${taskId} systemd unit`, '--body', body], { cwd: wt, encoding: 'utf8', timeout: 180000 })
    const m = /PR #(\d+):\s*(\S+)/.exec(out)
    return { ok: true, branch, worktree: wt, pr: m ? { number: Number(m[1]), url: m[2] } : null, warning: proposal.warning, estimate: proposal.estimate }
  } catch (e) {
    return { ok: false, error: String((e && e.stderr) || (e && e.message) || e).slice(0, 800), branch, worktree: wt }
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/reglament-propose.mjs --task <id> [--json] | --task <id> --create-pr --confirm')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  if (!opts.task) { console.error('нужен --task <id>'); return 2 }
  if (opts.createPr) {
    const res = createPrForTask(ROOT, opts.task, { confirm: opts.confirm })
    console.log(JSON.stringify(res, null, 2))
    return res.ok ? 0 : 1
  }
  const found = findProposal(ROOT, opts.task)
  if (!found.ok) { console.error(JSON.stringify(found)); return 2 }
  const { proposal } = found
  if (opts.json) console.log(JSON.stringify(proposal, null, 2))
  else {
    console.log(`${proposal.title} (${proposal.taskId}): режим ${proposal.mode}, механика ${proposal.mechanical ? 'да' : 'нет'}`)
    console.log(`команда: ${proposal.command}; расписание: ${found.task.schedule} → ${proposal.onCalendar || '—'}`)
    console.log(`предложение: ${proposal.unit || '—'}; ${proposal.canCreate ? 'можно создать draft-PR' : 'нельзя: ' + proposal.blockedReason}`)
    console.log(`оценка: ${proposal.estimate.runsPerMonth} прогонов/мес × ${proposal.estimate.perRunTokens} ток. = ${proposal.estimate.tokensPerMonth} ток./мес ≈ $${proposal.estimate.usdPerMonth}`)
    console.log(`риск: ${proposal.risk}`)
    if (proposal.serviceText) console.log('\n' + proposal.serviceText + '\n' + proposal.timerText)
  }
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
