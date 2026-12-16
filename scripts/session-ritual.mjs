#!/usr/bin/env node
// Единый помощник ритуалов сессии: чек-лист старта/закрытия и проверка артефактов.
// Использование: node scripts/session-ritual.mjs --start | --check [--branch <ветка>]
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function findCard(root, branch) {
  const dir = path.join(root, 'docs', 'sessions')
  let files = []
  try { files = readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'active.md') } catch { return null }
  for (const f of files.sort()) {
    const text = readFileSync(path.join(dir, f), 'utf8')
    if (new RegExp(`^branch:\\s*${branch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(text)) return path.join('docs', 'sessions', f)
  }
  return null
}

export function startChecklist() {
  return [
    'Ритуал сессии — старт/ход:',
    '1. Цель: create_goal (≤100 символов) / update_goal при смене задачи.',
    '2. План: todo_write (3–7 пунктов; последний — «Портал: …»).',
    '3. Заявка: node scripts/session-claim.mjs --claim "<пути>" --topic "<тема>".',
    '4. Карточка: docs/sessions/YYYY-MM-DD-<тема>.md (branch:, guards:, приёмка:).',
    '5. Результат: docs/history/<тема>-<дата>.md + append в inbox/duty/ledger.md с бэкапом.',
    '6. Стражи: Логик, Навигатор, Методист; P1 — в PR, P2/P3 — в бэклог.',
    '7. Закрытие: merge → node scripts/session-close.mjs <PR> → убрать ветку/дерево → ledger.',
  ].join('\n')
}

function main() {
  const argv = process.argv.slice(2)
  const branch = (() => { const i = argv.indexOf('--branch'); if (i >= 0 && argv[i + 1]) return argv[i + 1]; try { return execFileSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' }).trim() } catch { return '' } })()
  if (argv.includes('--start') || (!argv.includes('--check') && !argv.includes('--help'))) {
    console.log(startChecklist())
    if (!argv.includes('--start')) console.log('\n(режим --check — проверить карточку, индекс и журнал)')
    return
  }
  if (argv.includes('--help')) { console.log('node scripts/session-ritual.mjs --start | --check [--branch <ветка>]'); return }
  if (!branch) { console.error('session-ritual: пустая ветка'); process.exit(2) }
  const card = findCard(ROOT, branch)
  if (!card) { console.error(`session-ritual: нет карточки сессии для ветки ${branch} в docs/sessions/`); process.exit(1) }
  const steps = [
    ['карточка', [process.execPath, ['scripts/check-session-card.mjs', card]]],
    ['индекс сессий', [process.execPath, ['scripts/sessions-index.mjs', '--check']]],
    ['журнал Спирали', [process.execPath, ['scripts/spiral-journal-check.mjs', '--check']]],
  ]
  let ok = true
  for (const [name, [cmd, args]] of steps) {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' })
    if (r.status !== 0) { ok = false; console.error(`✗ ${name}: ${(r.stderr || r.stdout || '').trim().split('\n')[0]}`) }
    else console.log(`✓ ${name}`)
  }
  console.log(ok ? 'session-ritual: ритуал сессии в порядке' : 'session-ritual: есть замечания')
  process.exit(ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
