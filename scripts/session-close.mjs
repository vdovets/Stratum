#!/usr/bin/env node
/**
 * @file scripts/session-close.mjs
 * @role Закрытие сессии после мержа: карточка получает PR и статус «влито», индекс пересобирается.
 * @usage node scripts/session-close.mjs <номер PR | ветка> [--dry-run]
 * @invariants Только правит шапку своей карточки и пересобирает active.md; чужой код не трогает.
 * @exports pickCard, closeCard, findBranch
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CARDS = join(ROOT, 'docs', 'sessions')
const TOKEN_FILE = join(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', cwd: ROOT }).trim(), '..', 'secrets', 'gh-token')
const SLUG = 'vdovets/Stratum'

const git = (args) => execFileSync('git', args, { encoding: 'utf8', cwd: ROOT }).trim()

/** Ветка PR: аргумент — ветка, либо «PR:<номер>» из API. */
export function findBranch(arg, { api = null } = {}) {
  if (/^\d+$/.test(arg)) {
    if (!api) throw new Error('нужен API, чтобы найти ветку по номеру PR')
    return api(arg)
  }
  return arg
}

/** Карточка, у которой поле branch упоминает ветку отдельным токеном. */
export function pickCard(files, branch) {
  for (const file of files) {
    if (!file.path.startsWith('docs/sessions/')) continue
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(file.text)
    if (!head) continue
    const line = head[1].split(/\r?\n/).find((item) => item.startsWith('branch:'))
    if (!line) continue
    const tokens = line.slice('branch:'.length).split(/[→,+]/).map((t) => t.trim()).filter(Boolean)
    if (!tokens.includes(branch)) continue
    const title = head[1].split(/\r?\n/).find((item) => item.startsWith('topic:'))
    return { path: file.path, title: title ? title.slice('topic:'.length).trim() : '' }
  }
  return null
}

/** Шапка карточки: pr и status на «влито», остальное не трогаем. */
export function closeCard(text, { pr, sha, topic }) {
  let head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!head) throw new Error('в карточке нет шапки')
  let block = head[1]
  block = block.replace(/^pr:.*$/m, `pr: "#${pr} — влит ${sha}"`)
  block = block.replace(/^status:.*$/m, 'status: влито')
  if (!/^guards:/m.test(block)) throw new Error('в карточке нет поля guards')
  if (topic && !/^topic:/m.test(block)) throw new Error('в карточке нет поля topic')
  return text.replace(head[0], `---\n${block}\n---`)
}

function readCards() {
  return readdirSync(CARDS)
    .filter((name) => name.endsWith('.md') && name !== '_template.md' && name !== 'active.md')
    .map((name) => ({ path: 'docs/sessions/' + name, text: readFileSync(join(CARDS, name), 'utf8') }))
}

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const dryRun = process.argv.includes('--dry-run')
  if (!args.length) {
    console.error('использование: node scripts/session-close.mjs <номер PR | ветка> [--dry-run]')
    return 2
  }
  const token = existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, 'utf8').trim() : ''
  const api = (number) => {
    const out = execFileSync('curl', ['-fsSL', '-H', `Authorization: token ${token}`,
      `https://api.github.com/repos/${SLUG}/pulls/${number}`], { encoding: 'utf8' })
    const data = JSON.parse(out)
    if (!data.merged) throw new Error(`PR #${number} не влит`)
    return { branch: data.head.ref, sha: (data.merge_commit_sha || '').slice(0, 7), number }
  }
  let branch = args[0]
  let info = null
  if (/^\d+$/.test(branch)) {
    if (!token) { console.error('нет secrets/gh-token — передайте имя ветки'); return 2 }
    info = api(branch)
    branch = info.branch
  }
  if (!/^\d+$/.test(args[0])) {
    console.error('нужен номер PR: без него в карточке нечем доказать «влит» (фолбэк по ветке убран)')
    return 2
  }
  const card = pickCard(readCards(), branch)
  if (!card) { console.error('карточка для ветки не найдена: ' + branch); return 1 }
  const text = readFileSync(join(ROOT, card.path), 'utf8')
  const closed = closeCard(text, { pr: info.number, sha: info.sha, topic: card.title })
  if (!dryRun) {
    writeFileSync(join(ROOT, card.path), closed)
    execFileSync('node', ['scripts/sessions-index.mjs'], { cwd: ROOT, stdio: 'inherit' })
  }
  console.log(`${dryRun ? 'будет закрыта' : 'закрыта'}: ${card.path} (${info.sha})`)
  // Правило портала: закрытие сессии — последний момент, когда видно, обновилась ли книга.
  try {
    execFileSync('node', ['scripts/portal-sync.mjs', '--hint'], { cwd: ROOT, stdio: 'inherit' })
  } catch { /* подсказка не критична */ }
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exit(main())
}
