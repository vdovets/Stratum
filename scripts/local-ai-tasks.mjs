#!/usr/bin/env node
// Задачи локальной мини-ИИ из вкладки «ИИ-разгрузка» (галки var/token-tweaks.json).
// Всегда вне критического пути: выключено/таймаут/ошибка → детерминированный фолбэк, код 0.
//   node scripts/local-ai-tasks.mjs debts
//   node scripts/local-ai-tasks.mjs facts --file <файл>
//   node scripts/local-ai-tasks.mjs explain --file <файл> | "текст"
//   node scripts/local-ai-tasks.mjs report --file <файл>
//   node scripts/local-ai-tasks.mjs handoff --file <файл>
//   опции: --root <каталог> --json --timeout-ms 30000
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSettings } from '../infra/dsh-token-tweaks/index.js'
import { AI_TASK_KEY, AI_TIMEOUT_MS, runLocalAiTask } from '../infra/dsh-token-tweaks/ai.mjs'

const TASKS = Object.keys(AI_TASK_KEY)
const argv = process.argv.slice(2)
const flag = (name) => argv.includes(`--${name}`)
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback }
const root = opt('root', process.env.DSH_WORKSPACE || '/workspace')
const task = argv.find((x) => TASKS.includes(x)) || ''
if (!task) {
  console.error('нужна задача: ' + TASKS.join(' | '))
  process.exit(2)
}
const timeoutMs = Number(opt('timeout-ms', AI_TIMEOUT_MS))
const file = opt('file', '')
const valueOpts = new Set(['--file', '--root', '--timeout-ms'])
const positional = []
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (valueOpts.has(a)) { i += 1; continue }
  if (a === '--json' || a.startsWith('--')) continue
  if (a !== task) positional.push(a)
}
let input = ''
if (file) {
  try { input = readFileSync(file, 'utf8').slice(0, 8000) } catch (e) { console.error('не читается файл: ' + String(e.message || e)); process.exit(2) }
} else if (task === 'debts') {
  try {
    input = readFileSync(join(root, 'inbox', 'duty', 'ledger.md'), 'utf8')
      .split('\n').filter((l) => /^\s*-\s*\[ \]/.test(l)).join('\n').slice(0, 8000)
  } catch { input = '' }
} else {
  input = positional.join(' ').slice(0, 8000)
}

const settings = readSettings(root)
const result = await runLocalAiTask({ task, input, settings, timeoutMs })
if (flag('json')) {
  console.log(JSON.stringify(result, null, 2))
} else {
  const head = result.localAi
    ? '[локальная ИИ]'
    : `[детерминированный фолбэк${result.reason ? ': ' + result.reason : ''}]`
  console.log(head + '\n' + (result.draft || '(пусто)'))
}
process.exit(result.ok ? 0 : 2)
