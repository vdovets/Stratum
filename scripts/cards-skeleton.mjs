#!/usr/bin/env node
/**
 * @file scripts/cards-skeleton.mjs
 * @role Приводит старые карточки сессий к скелету устава, сохраняя исходный текст как архив.
 * @usage node scripts/cards-skeleton.mjs [--write] [--quiet]
 * @invariants Без --write ничего не меняет; факты не выдумывает — чего нет, помечает явно.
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

/** Карточка по скелету: шапка + разделы, исходный текст — в «Архив». */
export function migrateCard(text, name) {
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
    fields.pr && /^\d+$/.test(fields.pr.replace(/[^0-9]/g, '').slice(0, 4)) ? fields.pr : 'нет',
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
  const names = readdirSync(DIR).filter((n) => n.endsWith('.md') && !SKIP.has(n)).sort()
  const report = { total: names.length, changed: 0, already: 0 }
  for (const name of names) {
    const path = join(DIR, name)
    const text = readFileSync(path, 'utf8')
    if (checkCard(text, name).length === 0) { report.already += 1; continue }
    const migrated = migrateCard(text, name)
    if (write) writeFileSync(path, migrated.text)
    report.changed += 1
  }
  if (!quiet) console.log((write ? 'перенесено' : 'будет перенесено') + ': ' + report.changed + ' из ' + report.total + ' (уже по скелету: ' + report.already + ')')
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
