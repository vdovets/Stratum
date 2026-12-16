#!/usr/bin/env node
// Страж AGENTS.md: новые строки правил должны иметь ссылку на док или скрипт/команду.
// Сравнение с базой (по умолчанию origin/main); заголовки, пустые строки и HTML-комментарии не требуют.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function checkAddedLines(text) {
  const errors = []
  for (const raw of String(text).split('\n')) {
    if (!raw.startsWith('+') || raw.startsWith('+++')) continue
    const line = raw.slice(1).trim()
    if (!line || /^#{1,6}\s/.test(line) || /^<!--/.test(line)) continue
    const hasLink = /\[[^\]]+\]\([^)]+\)/.test(line)
    const hasCode = /`[^`]+`/.test(line)
    if (!hasLink && !hasCode) errors.push(line)
  }
  return errors
}

function main() {
  const argv = process.argv.slice(2)
  const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback }
  const root = path.resolve(opt('root', DEFAULT_ROOT))
  const base = opt('base', 'origin/main')
  const file = opt('file', 'AGENTS.md')
  const full = path.join(root, file)
  if (!existsSync(full)) { console.error(`agents-guard: нет ${file}`); process.exit(2) }
  let baseSha
  try {
    baseSha = execFileSync('git', ['rev-parse', '--verify', base], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch {
    console.error(`agents-guard: не найдена база ${base} (нужен git-клон с историей)`); process.exit(2)
  }
  let diff
  try {
    diff = execFileSync('git', ['diff', '--no-color', '--unified=0', baseSha, '--', file], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    console.error('agents-guard: git diff не удался: ' + String(e.message || e)); process.exit(2)
  }
  const errors = checkAddedLines(diff)
  const added = diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).length
  if (errors.length) {
    console.error('agents-guard: новые строки AGENTS.md без ссылки на док или скрипта/команды:')
    for (const e of errors) console.error('  ' + e.slice(0, 160))
    console.error('Добавьте ссылку [docs/…](docs/…) или команду/путь в `обратных кавычках`.')
    process.exit(1)
  }
  console.log(`agents-guard: добавлено строк — ${added}; все со ссылкой или командой`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
