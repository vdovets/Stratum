#!/usr/bin/env node
/**
 * @file scripts/sessions-archive-merged.mjs
 * @role Архивация карточек сессий, чьи ветки уже влиты в main: squash-мерж не делает
 *       ветку предком, поэтому preflight/сессии видят старые «в работе» вечно, и
 *       docs/sessions/active.md разрастается (P2 478: было 257 строк при лимите 2).
 * @usage node scripts/sessions-archive-merged.mjs [--apply] [--map <json>] [--pages N] [--root <path>] [--json]
 * @exports branchesOf, archiveText, planArchive
 * @invariants Правит только status/state/last-touched (и одну пустую строку, чтобы
 *       карточка уложилась в 40 строк при добавлении status); карточки без всех
 *       влитых веток и с завершённым статусом не трогает; без данных — код 2.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ACTIVE_STATUS_LIST, SESSIONS_DIR, SKIP_NAMES, isActiveCard, parseFrontMatter } from './sessions-index.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = resolve(HERE, '..')

/** Ветки карточки из `branch:` и `branches:`; аннотации PR и хвосты отбрасываем. */
export function branchesOf(data = {}) {
  const raw = []
  const branch = String(data.branch || '').trim()
  if (branch && branch !== '—' && branch !== 'не зафиксирована') raw.push(branch)
  const history = String(data.branches || '').trim().replace(/^\[|\]$/g, '')
  if (history) raw.push(history)
  const tokens = []
  for (const source of raw) {
    for (const part of source.split(/[→,+]/)) {
      const token = part
        .trim()
        .replace(/^["']|["']$/g, '')
        .replace(/\s*\([^)]*\).*$/, '')
        .replace(/\s+[—–-]\s+.*$/, '')
        .trim()
      if (!token || token === '—' || token === 'не зафиксирована') continue
      if (!tokens.includes(token)) tokens.push(token)
    }
  }
  return tokens
}

/** Текст карточки: status → влито; существующие state/last-touched тоже обновляем. */
export function archiveText(text, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!head) throw new Error('в карточке нет шапки')
  let block = head[1]
  const hadStatus = /^status:/m.test(block)
  block = block.replace(/^status:.*$/m, 'status: влито')
  if (!hadStatus) block += '\nstatus: влито'
  if (/^state:/m.test(block)) block = block.replace(/^state:.*$/m, 'state: archived')
  if (/^last-touched:/m.test(block)) block = block.replace(/^last-touched:.*$/m, `last-touched: ${today}`)
  let next = text.replace(head[0], `---\n${block}\n---`)
  if (next.split('\n').length > 41) {
    const bodyAt = next.indexOf('\n---\n', 4) + 5
    next = next.slice(0, bodyAt) + next.slice(bodyAt).replace(/\n\n/, '\n')
  }
  return next
}
/**
 * Какие карточки закрыть. Чистая функция для тестов.
 * @param {Array<{name:string,text:string}>} cards
 * @param {Set<string>} merged
 */
export function planArchive(cards, merged, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const updates = []
  const skipped = []
  for (const card of cards) {
    const data = parseFrontMatter(card.text)
    if (!data || !data.topic || !data.date) continue
    // Карточки без строки status — старый формат; если ветка влита, ставим status.
    if (!isActiveCard(data) && data.status !== undefined) continue
    const branches = branchesOf(data)
    if (!branches.length) {
      skipped.push({ name: card.name, reason: 'ветка не зафиксирована' })
      continue
    }
    if (!branches.every((branch) => merged.has(branch))) {
      skipped.push({ name: card.name, reason: 'не все ветки влиты' })
      continue
    }
    const next = archiveText(card.text, { today })
    if (next.split('\n').length > 41) {
      skipped.push({ name: card.name, reason: 'нет места под status (лимит 40 строк)' })
      continue
    }
    updates.push({ name: card.name, branches, text: next })
  }
  return { updates, skipped }
}

function parseArgs(argv) {
  const opts = { apply: false, json: false, map: null, pages: 10, root: DEFAULT_ROOT }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => {
      const next = argv[i + 1]
      if (!next) throw new Error(arg + ' без значения')
      i += 1
      return next
    }
    if (arg === '--apply') opts.apply = true
    else if (arg === '--json') opts.json = true
    else if (arg === '--map') opts.map = resolve(value())
    else if (arg === '--pages') opts.pages = Number(value())
    else if (arg === '--root') opts.root = resolve(value())
    else if (arg === '--help' || arg === '-h') opts.help = true
    else throw new Error('неизвестный аргумент: ' + arg)
  }
  return opts
}

function cardsOf(root) {
  const dir = join(root, SESSIONS_DIR)
  if (!existsSync(dir)) return []
  const cards = []
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.md') || SKIP_NAMES.has(name)) continue
    const file = join(dir, name)
    if (resolve(file) !== join(resolve(dir), name)) continue
    cards.push({ name, text: readFileSync(file, 'utf8') })
  }
  return cards
}

function mergedFromMap(file) {
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.merged) ? raw.merged : null
  if (!list) throw new Error('в --map нет массива merged')
  return new Set(list.map(String))
}

function mergedFromGitHub(pages) {
  const script = join(HERE, 'merged-branches.mjs')
  const result = spawnSync(process.execPath, [script, '--json', '--pages', String(pages)], {
    encoding: 'utf8',
  })
  let data = null
  try { data = JSON.parse(result.stdout || '{}') } catch { data = null }
  if (!data || !data.ok) {
    throw new Error('не проверить влитость: ' + ((data && data.reason) || (result.stderr || '').trim() || 'нет данных'))
  }
  const warning = String(result.stderr || '').trim()
  if (warning) console.error(warning)
  return new Set((data.merged || []).map(String))
}

const HELP = `Архивация влитых карточек сессий (P2 478, лимит active.md ≤2)

  node scripts/sessions-archive-merged.mjs           dry-run: показать, что закроется
  node scripts/sessions-archive-merged.mjs --apply   записать status: влито в карточки
  --map <json>   готовый ответ merged-branches.mjs --json (офлайн, тесты)
  --pages <N>    страницы закрытых PR GitHub (10 = 1000 PR; старые вне выборки не трогаем)
  --root <путь>  корень репозитория
  --json         машиночитаемый итог

Закрывает только активные статусы (${ACTIVE_STATUS_LIST.join('/')}), у которых
ВСЕ ветки из branch:/branches: влиты. После --apply пересоберите active.md.`

export async function main(argv = process.argv.slice(2)) {
  let opts
  try { opts = parseArgs(argv) } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }
  if (opts.help) { console.log(HELP); return 0 }

  let merged
  try {
    merged = opts.map ? mergedFromMap(opts.map) : mergedFromGitHub(opts.pages)
  } catch (error) {
    console.error('ошибка: ' + error.message + ' — считайте «неизвестно», а не «влито»')
    if (opts.json) console.log(JSON.stringify({ ok: false, reason: error.message, updates: [], skipped: [] }, null, 2))
    return 2
  }

  const cards = cardsOf(opts.root)
  const { updates, skipped } = planArchive(cards, merged)
  if (opts.apply) {
    const dir = resolve(opts.root, SESSIONS_DIR)
    for (const update of updates) writeFileSync(join(dir, update.name), update.text)
  }

  if (opts.json) {
    console.log(JSON.stringify({
      ok: true,
      applied: opts.apply,
      scanned: cards.length,
      updates: updates.map(({ name, branches }) => ({ name, branches })),
      skipped,
    }, null, 2))
  } else {
    for (const update of updates) {
      console.log((opts.apply ? 'закрыта: ' : 'будет закрыта: ') + update.name + ' (' + update.branches.join(', ') + ')')
    }
    for (const item of skipped) console.log('пропущена: ' + item.name + ' — ' + item.reason)
    console.log((opts.apply ? 'закрыто: ' : 'к архивации (dry-run): ') + updates.length +
      ' из ' + cards.length + ' карточек; пропущено: ' + skipped.length)
    if (updates.length || opts.apply) console.log('далее: node scripts/sessions-index.mjs')
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main()
  process.exit(code)
}
