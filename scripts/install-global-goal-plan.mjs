#!/usr/bin/env node
/**
 * @file scripts/install-global-goal-plan.mjs
 * @role Ставит и обновляет глобальный стандарт «цель и план на каждом ходу» в
 *       `$DSH_HOME/AGENTS.md` управляемым блоком, не затирая чужие правила.
 * @usage node scripts/install-global-goal-plan.mjs [--apply] [--home <dir>]
 * @invariants Без `--apply` только читает и печатает путь/изменится ли файл.
 *             Чужой текст вне маркеров сохраняется; повторный запуск идемпотентен.
 * @exports upsertGlobalAgents, installGlobalAgents, START, END, STANDARD
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const START = '<!-- goal-plan-standard:start -->'
export const END = '<!-- goal-plan-standard:end -->'

const SOURCE = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'docs', 'agents-global.md')

function goalPlanBlockFromSource() {
  try {
    const text = readFileSync(SOURCE, 'utf8')
    const start = text.indexOf(START)
    const end = text.indexOf(END)
    if (start < 0 || end < start) return ''
    return text.slice(start + START.length, end).trim()
  } catch { return '' }
}

// Один источник — docs/agents-global.md; локальная копия только запасной вариант.
export const STANDARD = goalPlanBlockFromSource() || `# Глобальный стандарт владельца: цель, план и токен

Действует во всех сессиях и проектах.

## Каждый ход
1. Первыми видимыми действиями — цель и план карточками. Нет активной цели — \`create_goal\` (≤100 символов); активная уже есть — не дублировать.
2. \`todo_write\` на каждый прямой ход: 3–5 пунктов для вопроса/обсуждения, 3–7 для работы. В рабочем плане предпоследний — «Итог сессии: ИИ/математика», последний — «Портал: …»; «точка сборки: инвентаризация» входит в пункт «Проверки»; в плане обсуждения — «Портал: продуктовых правок нет». В plan mode — сначала цель, план утверждается \`exit_plan_mode\`, \`todo_write\` после утверждения.
3. После каждого блока — строка «Простыми словами: ...» и строка «Без ИИ: ...». В конце хода: сделано — \`update_goal complete\`; продолжается — цель \`active\`.`

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Вставить/заменить управляемый блок, сохранив остальной текст файла. */
export function upsertGlobalAgents(existing = '', standard = STANDARD) {
  const text = String(existing || '')
  const block = `${START}\n${standard.trim()}\n${END}`
  const managed = new RegExp(`${escape(START)}[\\s\\S]*?${escape(END)}`)
  if (managed.test(text)) return text.replace(managed, block)
  // Первая установка после ручной правки: файл целиком — наш стандарт без маркеров.
  const ownOnly = ['# Глобальный стандарт владельца: цель и план на каждом ходу', '# Глобальный стандарт владельца: цель, план и токен'].some((title) => text.includes(title))
  if (!text.trim() || (ownOnly && !text.includes('<!--'))) {
    return block + '\n'
  }
  return text.replace(/\s*$/, '') + '\n\n' + block + '\n'
}

/** Прочитать/записать глобальный AGENTS.md; без apply — только посчитать. */
export function installGlobalAgents({ home = process.env.DSH_HOME || join(homedir(), '.dsh'), apply = false } = {}) {
  const file = join(home, 'AGENTS.md')
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const next = upsertGlobalAgents(existing)
  const changed = next !== existing
  if (apply && changed) {
    mkdirSync(home, { recursive: true })
    writeFileSync(file, next, 'utf8')
  }
  return { file, changed, applied: apply && changed }
}

export function main(argv = process.argv.slice(2)) {
  const opt = (name, fallback = '') => {
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/install-global-goal-plan.mjs [--apply] [--home <dir>]')
    return 0
  }
  const res = installGlobalAgents({ home: opt('--home', process.env.DSH_HOME || join(homedir(), '.dsh')), apply: argv.includes('--apply') })
  console.log(`${res.file}: ${res.changed ? (res.applied ? 'установлен/обновлён' : 'изменится (добавьте --apply)') : 'уже актуален'}`)
  return 0
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) process.exit(main())
