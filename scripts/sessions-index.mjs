#!/usr/bin/env node
/**
 * @file scripts/sessions-index.mjs
 * @role Один писатель `docs/sessions/active.md`: индекс собирается из шапок
 *       `docs/sessions/*.md`; `--check` ловит ручную правку и расхождение в CI.
 * @exports main, parseArgs, parseFrontMatter, renderBlock, collectSessions
 *
 * Зачем: `active.md` правили руками все сессии сразу — за 07.12 это дважды дало
 * конфликт rebase. Теперь одна строка таблицы — это файл сессии; `active.md`
 * генерируется и помечен «сгенерировано».
 *
 * Шапка файла сессии (front-matter, перед первым заголовком):
 *
 *   ---
 *   topic: Параллельные сессии 3 — претензии, мерж, уборка
 *   branch: feat/parallel-sessions-3
 *   worktree: .worktrees/parallel-sessions-3
 *   pr: '#204'
 *   status: в работе          # в работе | ждёт ревью | влито | припарковано
 *                             # (в шапке — только значение, без комментария)
 *   date: 2026-12-08
 *   ---
 *
 * Статус `влито` в индекс не попадает: строка снимается сама.
 *
 * Использование:
 *   node scripts/sessions-index.mjs                 # пересобрать active.md
 *   node scripts/sessions-index.mjs --check         # 0 — совпадает, 1 — разошёлся
 *   node scripts/sessions-index.mjs --json          # строки для портала
 *   node scripts/sessions-index.mjs --repo <путь>   # фикстуры
 *
 * Код возврата: 0 — ок, 1 — расхождение/ошибка файлов, 2 — аргументы.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')
export const SESSIONS_DIR = 'docs/sessions'
const INDEX = 'docs/sessions/active.md'
/** Файлы в каталоге сессий, которые индексом не являются: сам индекс и шаблон карточки. */
export const SKIP_NAMES = new Set(['active.md', '_template.md'])
const START = '<!-- sessions:start -->'
const END = '<!-- sessions:end -->'

export const ACTIVE_STATUS_LIST = ['в работе', 'ждёт ревью', 'припарковано']
const STATUS_ORDER = Object.fromEntries(ACTIVE_STATUS_LIST.map((status, index) => [status, index]))
/** Активная карточка: не архив и не завершённый статус. Старые карточки без строки
 *  status (их 34) в индекс не идут; для новых поле status обязательно (check-session-card). */
export function isActiveCard(data = {}) {
  if (String(data.state || '').trim().toLowerCase() === 'archived') return false
  if (data.status === undefined) return false
  const status = String(data.status || '').trim().toLowerCase()
  return !/^(влито|всё влито|архив|handoff|выложено|готово)/.test(status)
}
/** Лимит владельца (docs/parallel-sessions.md п. 10): одновременно не больше двух. */
export const MAX_ACTIVE = 2

export function parseArgs(argv) {
  const opts = {
    check: false, json: false, repo: DEFAULT_REPO, out: null, sessions: null, help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--check': opts.check = true; break
      case '--json': opts.json = true; break
      case '--help': case '-h': opts.help = true; break
      case '--repo': {
        const value = argv[i + 1]
        if (!value) throw new Error('--repo без значения')
        opts.repo = resolve(value); i += 1; break
      }
      case '--out': {
        const value = argv[i + 1]
        if (!value) throw new Error('--out без значения')
        opts.out = resolve(value); i += 1; break
      }
      case '--sessions': {
        const value = argv[i + 1]
        if (!value) throw new Error('--sessions без значения')
        opts.sessions = resolve(value); i += 1; break
      }
      default: throw new Error('неизвестный аргумент: ' + arg)
    }
  }
  return opts
}

/** Шапка файла сессии → объект (или null, если шапки нет). */
export function parseFrontMatter(text) {
  const source = String(text || '')
  if (!source.startsWith('---\n')) return null
  const end = source.indexOf('\n---', 4)
  if (end < 0) return null
  const data = {}
  for (const line of source.slice(4, end).split('\n')) {
    const match = /^([a-zA-Z_]+):\s*(.*)$/.exec(line.trim())
    if (!match) continue
    data[match[1].toLowerCase()] = match[2].replace(/^["']|["']$/g, '').trim()
  }
  return data
}

function cell(value) {
  return String(value === undefined || value === null || value === '' ? '—' : value)
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ')
}

/** Строки индекса из файлов сессий, отсортированные: статус, затем дата. */
export function collectSessions(dir) {
  const rows = []
  const skipped = []
  const inactive = []
  if (!existsSync(dir)) return { rows, skipped, inactive }
  for (const name of readdirSync(dir).sort()) {
    // Шаблон — не сессия: у него есть topic и date, и он иначе попадает в индекс строкой-образцом.
    if (!name.endsWith('.md') || SKIP_NAMES.has(name)) continue
    const file = join(dir, name)
    const data = parseFrontMatter(readFileSync(file, 'utf8'))
    if (!data) {
      skipped.push(name)
      continue
    }
    if (!data.topic || !data.date) {
      skipped.push(name)
      continue
    }
    const status = String(data.status || 'в работе').trim()
    if (!isActiveCard(data)) {
      inactive.push({ name, status: data.status || '(нет)' })
      continue
    }
    rows.push({
      topic: data.topic,
      branch: data.branch || '—',
      worktree: data.worktree || '—',
      pr: data.pr || '—',
      status,
      date: data.date,
      file,
    })
  }
  rows.sort((a, b) => {
    const sa = STATUS_ORDER[a.status] === undefined ? 9 : STATUS_ORDER[a.status]
    const sb = STATUS_ORDER[b.status] === undefined ? 9 : STATUS_ORDER[b.status]
    if (sa !== sb) return sa - sb
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    if (a.topic === b.topic) return 0
    return a.topic < b.topic ? -1 : 1
  })
  return { rows, skipped, inactive }
}

export function renderBlock(rows) {
  const lines = [
    START,
    '> Сгенерировано `node scripts/sessions-index.mjs` из `docs/sessions/*.md`.',
    '> Правьте **файл своей сессии** (шапку `---`), а не этот файл: индекс перезаписывается.',
    '',
    '| Тема | Ветка | Дерево | PR | Статус | Обновлено |',
    '|---|---|---|---|---|---|',
  ]
  for (const row of rows) {
    lines.push(`| ${cell(row.topic)} | \`${cell(row.branch)}\` | \`${cell(row.worktree)}\` | ` +
      `${cell(row.pr)} | ${cell(row.status)} | ${cell(row.date)} |`)
  }
  lines.push(END)
  return lines.join('\n')
}

/** Ручная таблица перед блоком — вторая точка правды (14.12): вычищаем при записи. */
export function stripManualTable(text) {
  // Вторая точка правды бывала и снизу от блока: replaceBlock сохраняет хвост
  // дословно, поэтому ручная строка после END уцелевала (находка 14.12).
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  const clean = (part) => part
    .split(/\r?\n/)
    .filter((line) => !/^\s*\|/.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
  if (start < 0) return clean(text)
  const before = clean(text.slice(0, start))
  const block = end > start ? text.slice(start, end + END.length) : text.slice(start)
  const after = end > start ? clean(text.slice(end + END.length)) : ''
  return before + block + after
}

function replaceBlock(text, block) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < 0 || end < start) {
    const trimmed = text.replace(/\s+$/, '')
    return trimmed + '\n\n' + block + '\n'
  }
  return text.slice(0, start) + block + text.slice(end + END.length)
}

function extractBlock(text) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < 0 || end < start) return null
  return text.slice(start, end + END.length)
}

const HELP = `Индекс активных сессий (docs/parallel-sessions.md, п. 10–11)

  node scripts/sessions-index.mjs           пересобрать docs/sessions/active.md
  node scripts/sessions-index.mjs --check   проверка: 0 — совпадает и ≤2 активных; 1 — расхождение/лимит
  node scripts/sessions-index.mjs --json    строки для портала
  --repo <путь>   фикстуры

Шапка файла сессии: topic, branch, worktree, pr, status, date.
В индексе только живые карточки (не влито/архив/handoff/выложено/готово);
пустой статус считается «в работе». Лимит активных строк — ${MAX_ACTIVE}.`

export async function main(argv = process.argv.slice(2)) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }
  if (opts.help) { console.log(HELP); return 0 }

  const sessionsDir = opts.sessions || join(opts.repo, SESSIONS_DIR)
  const outFile = opts.out || join(opts.repo, INDEX)
  const { rows, skipped, inactive } = collectSessions(sessionsDir)
  const block = renderBlock(rows)

  if (opts.json) {
    console.log(JSON.stringify({ rows, skipped, inactive, block }, null, 2))
    return 0
  }

  if (opts.check) {
    if (!existsSync(outFile)) {
      console.error('ошибка: нет ' + outFile + ' — соберите: node scripts/sessions-index.mjs')
      return 1
    }
    const current = extractBlock(readFileSync(outFile, 'utf8'))
    if (current === null) {
      console.error('ошибка: в active.md нет маркеров ' + START + ' / ' + END)
      return 1
    }
    const errors = []
    if (current !== block) {
      errors.push('active.md расходится с файлами сессий — пересоберите: ' +
        'node scripts/sessions-index.mjs (правьте шапку своей сессии, не active.md)')
    }
    if (rows.length > MAX_ACTIVE) {
      errors.push('активных сессий ' + rows.length + ' при лимите ' + MAX_ACTIVE +
        ' — закройте лишние: status: влито (свою карточку закрывает её сессия)')
    }
    if (errors.length) {
      for (const error of errors) console.error(error)
      return 1
    }
    if (skipped.length) {
      console.error('предупреждение: без шапки ' + skipped.length +
        ' файлов истории — строк в индексе нет (это нормально для старых сессий)')
    }
    console.log('индекс сессий: совпадает (' + rows.length + ' строк)')
    return 0
  }

  const text = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '# Активные сессии\n\n'
  const next = replaceBlock(stripManualTable(text), block)
  writeFileSync(outFile, next)
  console.log('active.md: ' + rows.length + ' строк из ' + sessionsDir)
  if (inactive.length) console.log('   неактивных статусов (не в индексе): ' + inactive.length + ' файлов')
  if (rows.length > MAX_ACTIVE) {
    console.log('   предупреждение: активных сессий ' + rows.length + ' при лимите ' + MAX_ACTIVE +
      ' — закройте лишние: status: влито')
  }
  if (skipped.length) console.log('   без шапки (история, не в индексе): ' + skipped.length + ' файлов')
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main()
  process.exit(code)
}
