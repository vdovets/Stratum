#!/usr/bin/env node
// Контур-смотритель: детерминированно проверяет производные снимки и сам
// пересобирает их в чистой ветке (PR с авто-мержем). Без ИИ.
//
//   node scripts/contour-keeper.mjs --check    # только проверка
//   node scripts/contour-keeper.mjs --fix      # исправить снимки в чистой ветке + PR
//
// Сюда входят снимки, которые ломались после squash-мержа и смены тегов:
// индекс сессий, релизы, карты портала, претензии, инвентарь. Это не замена
// кросс-тесту и не замена ИИ: только механика производных файлов.

import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

export const CHECKS = [
  { name: 'сессии', script: 'scripts/sessions-index.mjs', args: ['--check'], writer: ['scripts/sessions-index.mjs', []] },
  { name: 'релизы', script: 'scripts/releases.mjs', args: ['--check'], writer: ['scripts/releases.mjs', ['--write']] },
  { name: 'карты', script: 'scripts/maps-sync.mjs', args: ['--check'], writer: ['scripts/maps-sync.mjs', ['--write']] },
  { name: 'претензии', script: 'scripts/portal-claims.mjs', args: ['--check'], writer: ['scripts/portal-claims.mjs', []] },
  { name: 'инвентарь', script: 'scripts/inventory.mjs', args: ['--check'], writer: ['scripts/inventory.mjs', ['--write']] },
]
export const WRITERS = CHECKS.map((c) => c.writer)

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...opts })
  return { status: res.status, out: `${res.stdout || ''}${res.stderr || ''}`.trim() }
}

function checkAll(root) {
  const failed = []
  for (const step of CHECKS) {
    if (!existsSync(join(root, step.script))) { failed.push(step.name); continue }
    const res = run(process.execPath, [join(root, step.script), ...step.args], { cwd: root })
    if (res.status !== 0) failed.push(step.name)
  }
  return failed
}

function runWriters(root) {
  for (const [script, args] of WRITERS) {
    const res = run(process.execPath, [join(root, script), ...args], { cwd: root })
    if (res.status !== 0) throw new Error(script + ': ' + res.out.split('\n').slice(-4).join(' | '))
  }
}

function cleanWorktree(root, wt, branch) {
  try { run('git', ['-C', root, 'worktree', 'remove', '--force', wt]) } catch { /* уже нет */ }
  try { run('git', ['-C', root, 'branch', '-D', branch]) } catch { /* уже нет */ }
}

function main(argv = process.argv.slice(2)) {
  const fix = argv.includes('--fix')
  const root = ROOT
  let failed = checkAll(root)
  if (!failed.length) {
    console.log('контур: снимки свежие (5/5)')
    return 0
  }
  console.log('контур: отстают снимки — ' + failed.join(', '))
  if (!fix) return 1
  if (run('git', ['-C', root, 'status', '--porcelain', '--untracked-files=no']).out.trim()) {
    console.log('контур: в /workspace есть незакоммиченные правки — не трогаю, повторит следующий запуск')
    return 0
  }
  run('git', ['-C', root, 'fetch', '-q', 'origin', '--prune'])
  const now = new Date()
  const date = now.toISOString().slice(0, 10)
  const stamp = date.replace(/-/g, '') + '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0')
  const wt = join(root, '.worktrees', `contour-${stamp}`)
  const branch = `chore/contour-${stamp}`
  const add = run('git', ['-C', root, 'worktree', 'add', '-q', wt, '-b', branch, 'origin/main'])
  if (add.status !== 0) { console.error('контур: worktree не создан — ' + add.out.slice(0, 200)); return 1 }
  try {
    runWriters(wt)
    if (!run('git', ['-C', wt, 'status', '--porcelain', '--untracked-files=no']).out.trim()) {
      console.log('контур: пересборка ничего не изменила — снимки уже свежие')
      return 0
    }
    const cardRel = `docs/sessions/${date}-contour.md`
    writeFileSync(join(wt, cardRel), [
      '---',
      `topic: Контур — автосборка снимков ${date}`,
      `branch: ${branch}`,
      `worktree: ${wt}`,
      'pr: —',
      'status: готово',
      'state: archived',
      `last-touched: ${date}`,
      `date: ${date}`,
      'guards: pending',
      'приёмка: 0 вопросов — автоматическая пересборка производных снимков',
      'долгов заведено: 0 / в очереди: 0',
      '---',
      `# Контур — автосборка снимков ${date}`,
      '## Цель и контракт',
      'Детерминированно пересобрать производные снимки, которые отстали от main; PR с авто-мержем.',
      '## План',
      '- [x] Проверка снимков и пересборка в чистой ветке.',
      'Портал: продуктовых правок нет (только снимки/карточка).',
      '## Сделано',
      `- Отстали: ${failed.join(', ')}; пересобраны в ветке ${branch}.`,
      '## Сомнения',
      '- Автоматический прогон без ИИ; стражи не запускались.',
      '## Проверки',
      '- node scripts/contour-keeper.mjs --check|--fix; снимки пересобраны писателями.',
      '## Публикация',
      'нет',
      '## Дифф',
      `- обновлены производные снимки; ${cardRel}.`,
      '## Долги',
      '- нет',
      `проверено: ${date}, scripts/contour-keeper.mjs`,
      'Простыми словами: контур сам пересобрал отставшие снимки и открыл PR.',
      'Без ИИ: проверка, пересборка, коммит и PR — скриптом.',
    ].join('\n') + '\n')
    // Карточка меняет active.md и инвентарь — пересобираем после неё, инвентарь последним.
    runWriters(wt)
    const files = run('git', ['-C', wt, 'status', '--porcelain']).out.split('\n').filter(Boolean).map((l) => l.slice(3))
    if (!files.length) { console.log('контур: изменений нет'); return 0 }
    run('git', ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local', '-C', wt, 'add', '-A'])
    run('git', ['-c', 'user.name=dsh-agent', '-c', 'user.email=agent@stratum.local', '-C', wt, 'commit', '-q', '-m', `chore(contour): refresh snapshots ${date}`])
    const push = run('git', ['-C', wt, 'push', '-q', '-u', 'origin', branch])
    if (push.status !== 0) throw new Error('push: ' + push.out.slice(-200))
    const reason = 'регламент contour-keeper без модели: автоматическая ветка, DSH-сессии нет'
    const pr = run(process.execPath, [join(root, 'scripts', 'gh-pr.mjs'), '--auto', '--title', `chore(contour): refresh snapshots ${date}`, '--allow-no-guards=' + reason, '--allow-no-preflight=' + reason, '--body', `Контур-смотритель: отстали снимки (${failed.join(', ')}). Пересобраны в ветке ${branch}; проверки — CI. Обход guards: ${reason}.\npreflight-bypass: ${reason}`], { cwd: wt })
    const line = pr.out.split('\n').find((l) => l.includes('PR #')) || pr.out.slice(-300)
    console.log(line)
    if (pr.status !== 0) throw new Error('gh-pr: ' + pr.out.slice(-300))
    return 0
  } catch (error) {
    console.error('контур: ошибка — ' + String(error.message || error))
    return 1
  } finally {
    cleanWorktree(root, wt, branch)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main()
}
