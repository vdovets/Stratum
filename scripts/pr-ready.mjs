#!/usr/bin/env node
/**
 * @file scripts/pr-ready.mjs
 * @role Локальный предполётный прогон перед `gh-pr`: те гейты, которые CI всё равно
 *       проверит, но проверка в CI стоит ~10 минут и круга ожидания.
 * @usage node scripts/pr-ready.mjs [--json] [--network]
 * @exports STEPS, run, main
 * @invariants Только читает репозиторий и запускает готовые скрипты; никому не пишет.
 *
 * Зачем: 13.12 девять красных прогонов CI были на проверках, которые воспроизводятся
 * локально за полминуты (снимок претензий читал HEAD, index разошёлся с карточкой,
 * снимок релизов недетерминирован из-за `--short`). Стражи предложили один вход.
 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Шаги предполётного прогона: имя → аргументы node-скрипта. */
export const STEPS = [
  { name: 'снимок претензий', script: 'scripts/portal-claims.mjs', args: ['--check'] },
  { name: 'индекс сессий', script: 'scripts/sessions-index.mjs', args: ['--check'] },
  { name: 'снимок релизов', script: 'scripts/releases.mjs', args: ['--check'] },
  { name: 'карточки сессий', script: 'scripts/check-session-card.mjs', args: ['--all'] },
  { name: 'живые ссылки', script: 'scripts/links-check.mjs', args: [] },
  { name: 'норма корпуса', script: 'scripts/norma.mjs', args: ['--check'] },
]

/**
 * Прогнать шаги. `run` подменяется в тестах.
 * @param {{steps?: Array<{name:string, script:string, args:string[]}>, json?: boolean, network?: boolean, run?: Function, root?: string}} [options]
 * @returns {{ok: boolean, steps: Array<{name:string, ok:boolean, out:string}>}}
 */
export function run(options = {}) {
  const { json = false, network = false, root = ROOT } = options
  const runner = options.run || ((step) => {
    const res = spawnSync(process.execPath, [join(root, step.script), ...step.args], {
      cwd: root, encoding: 'utf8',
    })
    return { ok: res.status === 0, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
  })
  const steps = [...(options.steps || STEPS)]
  if (network) {
    steps.push({ name: 'версии и занятость', script: 'scripts/check-branch.mjs', args: ['--quiet', '--network'] })
  }
  const results = steps.map((step) => {
    const { ok, out } = runner(step)
    return { name: step.name, ok, out }
  })
  const ok = results.every((r) => r.ok)
  if (json) {
    console.log(JSON.stringify({ ok, steps: results }, null, 2))
  } else {
    for (const r of results) {
      console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `\n   ${r.out.split('\n').slice(-3).join('\n   ')}`}`)
    }
    console.log(ok ? 'предполётно: чисто — можно открывать PR' : 'предполётно: есть отказы — правьте до PR')
  }
  return { ok, steps: results }
}

export function main(argv = process.argv.slice(2)) {
  const { ok } = run({ json: argv.includes('--json'), network: argv.includes('--network') })
  return ok ? 0 : 1
}

if (process.argv[1] && process.argv[1].endsWith('pr-ready.mjs')) {
  process.exit(main())
}
