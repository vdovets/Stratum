#!/usr/bin/env node
/**
 * @file scripts/pr-ready.mjs
 * @role Локальный предполётный прогон перед `gh-pr`: те гейты, которые CI всё равно
 *       проверит, но проверка в CI стоит ~10 минут и круга ожидания.
 * @usage node scripts/pr-ready.mjs [--json] [--network] [--scope=all|own|repo] [--soft]
 * @exports STEPS, run, main
 * @invariants Только читает репозиторий и запускает готовые скрипты; никому не пишет.
 * @scope own — правки этой ветки (блокирует PR), repo — состояние репозитория (витрина),
 *        all — оба слоя (старт сессии и CI). Решение 14.12: блокирует только свой дифф.
 *
 * Зачем: 13.12 девять красных прогонов CI были на проверках, которые воспроизводятся
 * локально за полминуты (снимок претензий читал HEAD, index разошёлся с карточкой,
 * снимок релизов недетерминирован из-за `--short`). Стражи предложили один вход.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { RELEVANT as MEMORY_ACCEPT_PATHS } from './memory-accept-check.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Шаги предполётного прогона. `scope:` отвечает на вопрос «кто виноват, если красный»:
 * - `own`  — правки этой ветки: автор может починить сам, гейт блокирует PR;
 * - `repo` — состояние всего репозитория: чужая карточка или отставший снимок,
 *   поэтому это видимость, а не стена (решение 14.12: блокирует только свой дифф).
 */
export const STEPS = [
  { name: 'снимок претензий', script: 'scripts/portal-claims.mjs', args: ['--check'], scope: 'repo' },
  { name: 'индекс сессий', script: 'scripts/sessions-index.mjs', args: ['--check'], scope: 'repo' },
  { name: 'снимок релизов', script: 'scripts/releases.mjs', args: ['--check'], scope: 'repo' },
  { name: 'карточки сессий', script: 'scripts/check-session-card.mjs', args: ['--all'], scope: 'own', cardsFromDiff: true },
  { name: 'доказательства утверждений', script: 'scripts/claim-evidence.mjs', args: [], scope: 'own', docsFromDiff: true },
  { name: 'живые ссылки', script: 'scripts/links-check.mjs', args: [], scope: 'repo' },
  { name: 'решения (expert gate)', script: 'scripts/idea-gate.mjs', args: [], scope: 'own', decisionsFromDiff: true },
  { name: 'структура документов', script: 'scripts/check-docs-structure.mjs', args: ['--quiet'], scope: 'repo' },
  { name: 'журнал инцидентов', script: 'scripts/spiral-journal-check.mjs', args: ['--check'], scope: 'repo' },
  { name: 'норма корпуса', script: 'scripts/norma.mjs', args: ['--check'], scope: 'repo' },
  { name: 'проекции change record', script: 'scripts/change-record.mjs', args: ['--check'], scope: 'own' },
  { name: 'правило «сначала софт»', script: 'scripts/software-first-check.mjs', args: [], scope: 'own' },
  { name: 'скилы (фронтматтер)', script: 'scripts/skills-check.mjs', args: [], scope: 'own' },
  { name: 'скелет (правила/скилы/плагины)', script: 'scripts/skeleton-guard.mjs', args: [], scope: 'own' },
  { name: 'реестр скриптов', script: 'scripts/scripts-catalog.mjs', args: ['--check'], scope: 'own' },
  { name: 'карты портала', script: 'scripts/maps-sync.mjs', args: ['--check'], scope: 'own' },
  { name: 'Простыми словами', script: 'scripts/session-blocks-check.mjs', args: [], scope: 'own' },
  { name: 'приёмка лёгкой памяти', script: 'scripts/memory-accept-check.mjs', args: [], scope: 'own', paths: MEMORY_ACCEPT_PATHS },
  { name: 'счётчики дел', script: 'scripts/counters-guard.mjs', args: ['--check'], scope: 'own' },
]

export function run(options = {}) {
  const { json = false, network = false, root = ROOT, scope = 'all', files = [] } = options
  // Витрина по определению не блокирует: иначе текст «не блокируют PR» врёт (14.12).
  const soft = options.soft ?? scope === 'repo'
  const runner = options.run || ((step) => {
    const res = spawnSync(process.execPath, [join(root, step.script), ...step.args], {
      cwd: root, encoding: 'utf8',
    })
    return { ok: res.status === 0, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
  })
  const wanted = [...(options.steps || STEPS)]
  if (network) {
    wanted.push({ name: 'версии и занятость', script: 'scripts/check-branch.mjs', args: ['--quiet', '--network'], scope: 'repo' })
  }
  // Свой слой — только шаги этой ветки; чужое (scope: repo) — витрина, а не стена.
  const steps = scope === 'all' ? wanted : wanted.filter((step) => (step.scope || 'repo') === scope)
  const cards = files.filter((file) => /^docs\/sessions\/[^/]+\.md$/.test(file) && !/\/(active|_template)\.md$/.test(file))
  const results = []
  for (const step of steps) {
    if (step.paths && scope === 'own') {
      const hit = files.filter((file) => step.paths.includes(file))
      if (!hit.length) { results.push({ name: step.name, ok: true, out: 'правок карты/локальной памяти нет — шаг пропущен' }); continue }
      const { ok, out } = runner({ ...step, args: [...step.args, '--files', hit.join(',')] })
      results.push({ name: step.name, ok, out })
      continue
    }
    if (step.docsFromDiff && scope === 'own') {
      // Утверждение о состоянии в изменённом документе требует строки «проверено:» (0023).
      const docs = files.filter((file) => String(file).endsWith('.md'))
      if (!docs.length) { results.push({ name: step.name, ok: true, out: 'документов в диффе нет — шаг пропущен' }); continue }
      const { ok, out } = runner({ ...step, args: ['--files', docs.join(',')] })
      results.push({ name: step.name, ok, out })
      continue
    }
    if (step.decisionsFromDiff) {
      const decisions = files.filter((file) => /^docs\/decisions\/[^/]+\.md$/.test(file) && !/(TEMPLATE|README)\.md$/i.test(file))
      if (!decisions.length) { results.push({ name: step.name, ok: true, out: 'решений в диффе нет — шаг пропущен' }); continue }
      const parts = decisions.map((file) => runner({ ...step, args: ['--check-file', file] }))
      results.push({ name: step.name, ok: parts.every((p) => p.ok), out: parts.map((p) => p.out).join('\n') })
      continue
    }
    if (step.cardsFromDiff && scope === 'own') {
      if (!cards.length) { results.push({ name: step.name, ok: true, out: 'карточек сессий в диффе нет — шаг пропущен' }); continue }
      const { ok, out } = runner({ ...step, args: cards })
      results.push({ name: step.name, ok, out })
      continue
    }
    const { ok, out } = runner(step)
    results.push({ name: step.name, ok, out })
  }
  const ok = results.every((r) => r.ok) || (soft && scope !== 'all')
  if (json) {
    console.log(JSON.stringify({ ok, soft: Boolean(soft), steps: results }, null, 2))
  } else {
    for (const r of results) {
      const mark = r.ok ? '✓' : soft ? '·' : '✗'
      const tail = r.out.split('\n').slice(-3).join('\n   ')
      const warn = r.ok && /внимание:/.test(r.out) ? `\n   ${r.out.split('\n').filter((line) => line.includes('внимание:')).slice(-2).join('\n   ')}` : ''
      console.log(`${mark} ${r.name}${r.ok ? warn : `\n   ${tail}`}`)
    }
    if (!results.length) console.log('(шагов этого слоя нет)')
    console.log(ok
      ? (scope === 'repo' ? 'витрина: замечания выше не блокируют PR' : 'предполётно: чисто — можно открывать PR')
      : 'предполётно: есть отказы — правьте до PR')
  }
  return { ok, soft: Boolean(soft), steps: results }
}

export function main(argv = process.argv.slice(2)) {
  const value = (name, def) => {
    const eq = argv.find((arg) => arg.startsWith(name + '='))
    if (eq) return eq.slice(name.length + 1)
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def
  }
  const scope = value('--scope', 'all')
  if (!['all', 'own', 'repo'].includes(scope)) {
    console.error('scope: all | own | repo (own — только правки этой ветки, repo — витрина)')
    return 2
  }
  // Свой слой из CLI видит дифф ветки: без этого оба own-шага молчали «пропущен».
  const filesArg = value('--files', '')
  let files = filesArg ? filesArg.split(',').map((x) => x.trim()).filter(Boolean) : []
  if (!files.length && scope !== 'repo') {
    try {
      files = execFileSync('git', ['diff', '--name-only', 'origin/main...HEAD'], { encoding: 'utf8', cwd: process.cwd() })
        .split(String.fromCharCode(10)).filter(Boolean)
    } catch (error) {
      console.error('не удалось получить файлы диффа: ' + (error.message || error))
      return 2
    }
  }
  const { ok } = run({
    json: argv.includes('--json'),
    network: argv.includes('--network'),
    scope,
    files,
    soft: argv.includes('--soft'),
  })
  return ok ? 0 : 1
}

if (process.argv[1] && process.argv[1].endsWith('pr-ready.mjs')) {
  process.exit(main())
}
