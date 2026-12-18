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
import { pathToFileURL } from 'node:url'

export const START = '<!-- goal-plan-standard:start -->'
export const END = '<!-- goal-plan-standard:end -->'

export const STANDARD = `# Глобальный стандарт владельца: цель и план на каждом ходу

Действует во всех сессиях, проектах и рабочих папках, где работает DSH.
Это правило владельца сильнее привычки «цель и план нужны только для долгой работы»:
для короткого вопроса, обсуждения или уточнения цель и план тоже обязательны и
показываются владельцу.

## Порядок каждого хода человека

1. Первыми видимыми действиями хода — до чтения файлов, вызова \`skill\` и любых
   других инструментов — убедиться, что есть активная цель и план, и показать их
   карточками.
   - Нет активной цели — вызови \`create_goal\` с одной фразой до ~100 символов:
     «<результат>; готово, когда <критерий>». Для вопроса или обсуждения цель —
     «ответить на вопрос ... / разобрать ...»; для одного короткого хода ставь
     \`max_goal_rounds: 1\` и завершай цель в конце этого же хода.
   - Активная цель уже есть — не создавай вторую. Если ход по прямой просьбе
     владельца меняет задачу, сначала \`update_goal\` (edit / complete / pause),
     потом работай в новой рамке.
   - План — \`todo_write\` на каждый прямой ход, даже если статусы не менялись:
     3–5 пунктов для ответа или обсуждения, 3–7 для работы. В рабочем плане
     последний пункт — «Портал: ...» (страница под изменение и проверка); в плане
     обсуждения последний пункт — «Портал: продуктовых правок нет».
   - В \`plan mode\` цель ставим сразу, план утверждается через \`exit_plan_mode\`;
     \`todo_write\` — после утверждения.
2. В каждом блоке работы: перед началом нового блока обновляй \`todo_write\`
   (текущий \`in_progress\`, закрытые \`completed\`, новый пункт добавь). После блока —
   одна строка «Простыми словами: ...». Не откладывай обновление плана до конца хода.
3. В конце хода: если цель этого хода выполнена — \`update_goal complete\`; если
   работа продолжается в следующих ходах — оставь цель \`active\`. План должен
   показывать фактические статусы.
4. Работа с файлами, инфраструктурой или продуктом дополнительно идёт по
   стандартному циклу: контекст и preflight → работа → проверки → стражи и
   публикация → портал. Обсуждение или вопрос — короткий цикл: суть → ответ →
   проверка → следующий шаг.

## Стандартный план рабочего блока

1. Контекст: AGENTS.md и правила, карта знаний, preflight, заявка сессии.
2. Рамка: цель, приёмка до работы, этот план.
3. Работа: <конкретные пункты>.
4. Проверки: <конкретные команды и гейты>.
5. Стражи и публикация: карточка, логик / навигатор / методист, PR.
6. Портал: страница под изменение обновлена, portal-sync зелёный.

Конкретные пункты добавляются внутрь «Работа» и «Проверки»; общий лимит — 7 пунктов.
Пункт «Портал» всегда последний.

## Короткий план обсуждения

1. Суть: что спросили и что нужно на выходе.
2. Ответ: <ключевой вывод или схема>.
3. Проверка: факты и ссылки, если нужны.
4. Следующий шаг (если нужен).
5. Портал: продуктовых правок нет — последним пунктом.

## Запреты

- Не отвечать на прямой ход без вызова \`todo_write\` и без активной цели или её создания.
- Не заменять план пересказом в тексте: карточки — основной носитель, текст дополняет.
- Не создавать вторую активную цель и не менять цель молча.
- Не заканчивать ход, оставляя план в статусе «в работе» там, где работа уже сделана.`

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Вставить/заменить управляемый блок, сохранив остальной текст файла. */
export function upsertGlobalAgents(existing = '', standard = STANDARD) {
  const text = String(existing || '')
  const block = `${START}\n${standard.trim()}\n${END}`
  const managed = new RegExp(`${escape(START)}[\\s\\S]*?${escape(END)}`)
  if (managed.test(text)) return text.replace(managed, block)
  // Первая установка после ручной правки: файл целиком — наш стандарт без маркеров.
  if (!text.trim() || (text.includes('# Глобальный стандарт владельца: цель и план на каждом ходу') && !text.includes('<!--'))) {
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
