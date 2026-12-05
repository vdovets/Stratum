#!/usr/bin/env node
// state — снимок состояния контура одним блоком markdown: без ручных цифр в отчётах.
//
// Зачем: «тестов N», «stale N», «main <hash>» в трёх документах расходились
// (правило «цифры не пишутся руками» было только для кросс-теста). Здесь всё из
// источников: /health моста, git, файлы тестов.
//
// Использование:
//   node scripts/state.mjs            # markdown-блок для отчёта/документа
//   node scripts/state.mjs --json     # те же данные машиночитаемо
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const asJson = process.argv.includes('--json')

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch { return '' }
}

async function health() {
  try {
    const res = await fetch('http://tgbridge:8098/health', { signal: AbortSignal.timeout(3000) })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

function testFiles() {
  try {
    const dir = join(ROOT, 'projects', 'tgbridge', 'test')
    return readdirSync(dir).filter((f) => f.endsWith('.test.js')).length
  } catch { return 0 }
}

const h = await health()
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'])
const head = git(['rev-parse', '--short', 'HEAD'])
const upstream = git(['rev-parse', '--short', 'origin/main'])
let ahead = ''
let behind = ''
if (upstream) {
  ahead = git(['rev-list', '--count', `origin/main..HEAD`])
  behind = git(['rev-list', '--count', `HEAD..origin/main`])
}
const dirty = git(['status', '--porcelain'])
const tag = git(['describe', '--tags', '--abbrev-ref', '--exact-match', 'HEAD'])

const data = {
  prod: h ? { version: h.version, active: h.active, queued: h.queued, stale: h.stale, reconnects: h.reconnects, wsDrops: h.wsDrops ?? null, mirror: h.mirror } : null,
  git: { branch, head, upstream, ahead, behind, dirty: dirty !== '', tag: tag || null },
  tests: { files: testFiles() },
  takenAt: new Date().toISOString(),
}

if (asJson) {
  console.log(JSON.stringify(data, null, 2))
  process.exit(0)
}

const lines = []
lines.push('Состояние контура (снято скриптом `scripts/state.mjs`):')
lines.push('')
lines.push('| Что | Значение |')
lines.push('|---|---|')
if (data.prod) {
  lines.push(`| Прод \`tgbridge\` | **${data.prod.version}** |`)
  lines.push(`| Занятость | active ${data.prod.active}, queued ${data.prod.queued} |`)
  lines.push(`| Зеркало | delivered ${data.prod.mirror?.delivered ?? '?'}, failed ${data.prod.mirror?.failed ?? '?'}, lag ${data.prod.mirror?.lagAvgMs ?? '?'}/${data.prod.mirror?.lagMaxMs ?? '?'} мс |`)
  lines.push(`| Привязки | stale ${data.prod.stale} |`)
  lines.push(`| Подписки | reconnects ${data.prod.reconnects}, wsDrops ${data.prod.wsDrops ?? '—'} |`)
} else {
  lines.push('| Прод `tgbridge` | /health недоступен |')
}
lines.push(`| Ветка | \`${branch}\` @ \`${head}\`${tag ? `, тег \`${tag}\`` : ''} |`)
lines.push(`| origin/main | \`${upstream || '?'}\`${ahead !== '' ? ` (впереди ${ahead}, позади ${behind})` : ''} |`)
lines.push(`| Рабочее дерево | ${data.git.dirty ? '**есть незакоммиченные файлы**' : 'чисто'} |`)
lines.push(`| Тестовые файлы | ${data.tests.files} (запуск: \`cd projects/tgbridge && npm run verify\`) |`)
console.log(lines.join('\n'))
