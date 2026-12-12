#!/usr/bin/env node
/**
 * @file scripts/cards-skeleton.mjs
 * @role Приводит старые карточки сессий к скелету устава, сохраняя исходный текст как архив.
 * @usage node scripts/cards-skeleton.mjs [--write] [--quiet] [--dir <каталог>]
 * @invariants Без --write ничего не меняет; факты не выдумывает — чего нет, помечает явно.
 *             Повторный --write не наращивает «Архив»: карточка по скелету уже не переносится.
 *             «Публикация» — sha или «нет», но не номер PR: номер PR живёт в поле pr:.
 * @exports migrateCard
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkCard } from './check-session-card.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = join(ROOT, 'docs', 'sessions')
const SKIP = new Set(['_template.md', 'active.md'])

const NOT_KNOWN = 'в архиве не зафиксировано'
const SHA = /^[0-9a-f]{7,40}$/i

/**
 * Значение для раздела «Публикация»: только sha или «нет».
 *
 * Раньше сюда подставлялось значение поля pr: — карточка с «#512» снова не проходила
 * проверку, и следующий --write дописывал второй «Архив» (файл рос на каждой прогоне).
 * Берём sha из старого раздела «Публикация» или из шапки; номер PR — никогда.
 */
export function publication(fields, body) {
  const fromBody = /^##\s+Публикация[^\n]*\n+\s*([^\n]*)/im.exec(body || '')
  for (const value of [fromBody && fromBody[1], fields.publication, fields.pr]) {
    const token = (value || '').trim()
    if (SHA.test(token)) return token
  }
  return 'нет'
}

/** Разбор шапки и заголовка: только то, что действительно написано. */
function parse(text, name) {
  const head = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  const fields = {}
  if (head) {
    for (const line of head[1].split(/\r?\n/)) {
      const m = /^([a-z_]+):\s*(.*)$/i.exec(line)
      if (m) fields[m[1].toLowerCase()] = m[2].trim()
    }
  }
  const body = head ? text.slice(head[0].length) : text
  const title = /^#\s+(.+)$/m.exec(body)
  const date = /(\d{4}-\d{2}-\d{2})/.exec(name)
  return { fields, body: body.trim(), title: title ? title[1].trim() : name.replace(/\.md$/, ''), date: date ? date[1] : NOT_KNOWN }
}

/** Карточка по скелету: шапка + разделы, исходный текст — в «Архив».
 *  Карточка, которая уже проходит проверку формы, возвращается без изменений: так
 *  повторный перенос не может вложить архив в архив. */
export function migrateCard(text, name) {
  if (checkCard(text, name).length === 0) return { text, legacy: /^legacy:\s*true$/m.test(text) }
  const { fields, body, title, date } = parse(text, name)
  const guards = fields.guards && !/^pending$/i.test(fields.guards) ? fields.guards : 'не прогонялись'
  const lines = [
    '---',
    'topic: ' + (fields.topic || title),
    'branch: ' + (fields.branch && fields.branch !== '—' ? fields.branch : 'не зафиксирована'),
    'worktree: ' + (fields.worktree || 'не зафиксировано'),
    'pr: ' + (fields.pr && fields.pr !== '—' ? fields.pr : '—'),
    'status: ' + (fields.status || 'архив'),
    'date: ' + (/^\d{4}-\d{2}-\d{2}$/.test(fields.date || '') ? fields.date : date),
    'guards: ' + guards,
    'legacy: true',
    '---',
    '# ' + (fields.topic || title),
    '## Цель и контракт',
    'Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.',
    '## Проверки',
    'Отдельно не зафиксированы; что запускалось — видно в архиве.',
    '## Сомнения',
    'нет',
    '## Публикация',
    publication(fields, body),
    '## Дифф',
    'см. архив ниже',
    'приёмка: не проводилась (карточка до скелета)',
    'Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.',
    '## Архив (до скелета)',
    body,
    '',
  ]
  return { text: lines.join('\n'), legacy: true }
}

function main() {
  const write = process.argv.includes('--write')
  const quiet = process.argv.includes('--quiet')
  const dirAt = process.argv.indexOf('--dir')
  const dir = dirAt >= 0 && process.argv[dirAt + 1] ? process.argv[dirAt + 1] : DIR
  const names = readdirSync(dir).filter((n) => n.endsWith('.md') && !SKIP.has(n)).sort()
  const report = { total: names.length, changed: 0, already: 0 }
  for (const name of names) {
    const path = join(dir, name)
    const text = readFileSync(path, 'utf8')
    if (checkCard(text, name).length === 0) { report.already += 1; continue }
    const migrated = migrateCard(text, name)
    if (write) writeFileSync(path, migrated.text)
    report.changed += 1
  }
  if (!quiet) {
    if (dir !== DIR) console.log('каталог: ' + dir)
    console.log((write ? 'перенесено' : 'будет перенесено') + ': ' + report.changed + ' из ' + report.total + ' (уже по скелету: ' + report.already + ')')
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
