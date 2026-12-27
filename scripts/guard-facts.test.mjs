import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatBrief, factsDiffStat, linksCount, factsSnapshot, freezeBrief, planHasPortal, isCardText } from './guard-facts.mjs'

const base = {
  cardPath: 'docs/sessions/a.md',
  cardText: 'Простыми словами: ок',
  cardErrors: [],
  planPortal: true,
  portal: { ok: true, out: '' },
  links: { ok: true, out: '' },
  claims: 'заявок нет',
  blocks: { steps: 80, replies: 5, blocks: 2, visibleReplies: 4, unchecked: [] },
  blockCheck: { ok: true, need: 4, steps: 80, blocks: 2, visible: 4, unchecked: [] },
  diffStat: '1 file changed',
  status: '',
  base: 'origin/main',
}

test('formatBrief: собирает автопроверки, заявки, дифф и карточку', () => {
  const text = formatBrief(base)
  assert.match(text, /portal-sync\): зелёный/)
  assert.match(text, /links-check\): зелёные/)
  assert.match(text, /пункт «Портал» в плане: есть/)
  assert.match(text, /«Простыми словами» и «Без ИИ»: шагов 80, видимых реплик-итогов 4, строк «Простыми словами» 2, без полной пары 0 — ок/)
  assert.match(text, /## Заявки сессий/)
  assert.match(text, /## Карточка сессии/)
})

test('formatBrief: красные гейты, отсутствие журнала и пункта Портал видны явно', () => {
  const text = formatBrief({ ...base, portal: { ok: false, out: 'страница не обновлена' }, blocks: null, blockCheck: null, cardErrors: ['больше 40 строк'], planPortal: false })
  assert.match(text, /пункт «Портал» в плане: НЕТ/)
  assert.match(text, /portal-sync\): КРАСНЫЙ — страница не обновлена/)
  assert.match(text, /журнал сессии не найден/)
  assert.match(text, /ошибок 1/)
})

test('factsDiffStat: рабочее дерево, untracked и коммиты ветки; без чужого HEAD~1', () => {
  const calls = []
  const git = (args) => {
    calls.push(args.join(' '))
    if (args.includes('origin/main...HEAD')) return 'docs/a.md | 2 +-'
    if (args[0] === 'diff' && args[2] === 'HEAD') return ' docs/b.md | 1 +'
    if (args.includes('--others')) return 'docs/new.md'
    return ''
  }
  const out = factsDiffStat(git, 'origin/main')
  assert.match(out, /docs\/a\.md/)
  assert.match(out, /рабочее дерево:/)
  assert.match(out, /docs\/b\.md/)
  assert.match(out, /untracked:/)
  assert.match(out, /docs\/new\.md/)
  assert.ok(!calls.some((call) => call.includes('HEAD~1')))
  assert.equal(factsDiffStat(() => '', 'origin/main'), '')
})

test('formatBrief: показывает счёт файлов из links-check', () => {
  const text = formatBrief({ ...base, links: { ok: true, out: 'ссылки: чисто (855 файлов)' } })
  assert.match(text, /links-check\): зелёные \(855 файлов\)/)
  assert.equal(linksCount('ссылки: чисто (855 файлов)'), '855 файлов')
  assert.equal(linksCount(''), null)
})

test('formatBrief: пропуски по репликам видны, а не прячутся за порогом', () => {
  const text = formatBrief({
    ...base,
    blocks: { steps: 80, replies: 5, blocks: 2, visibleReplies: 3, unchecked: [{ turn: 2, missing: ['Без ИИ'] }] },
    blockCheck: { ok: false, need: 3, unchecked: [{ turn: 2, missing: ['Без ИИ'] }] },
  })
  assert.match(text, /без полной пары 1 — ВНИМАНИЕ/)
  assert.match(text, /пропуск: ход 2 — нет «Без ИИ»/)
})

test('factsSnapshot и freezeBrief: замороженный снимок с sha256 для инцидента', () => {
  const snap = factsSnapshot(base)
  assert.equal(snap.portalOk, true)
  assert.equal(snap.blocks.visibleReplies, 4)
  const dir = mkdtempSync(join(tmpdir(), 'guard-facts-'))
  const file = join(dir, 'facts', 'S-2026-12-0001.md')
  const frozen = freezeBrief(formatBrief(base), file)
  const text = readFileSync(file, 'utf8')
  assert.match(frozen.sha256, /^[0-9a-f]{64}$/)
  assert.match(text, new RegExp(`sha256:${frozen.sha256}`))
  assert.match(text, /# Факты для стражей/)
})

test('planHasPortal: «Портал» только в секции ## План', () => {
  assert.equal(planHasPortal('## План\n1. Работа — pending\nПортал: portal-sync\n## Проверки\n- ок'), true)
  assert.equal(planHasPortal('## План\n1. Работа — pending\n## Проверки\nПортал: portal-sync'), false)
  assert.equal(planHasPortal('## Сомнения\n2. Портал — вне плана'), false)
  assert.equal(planHasPortal('## План\n- **Портал:** portal-sync'), true)
  assert.equal(planHasPortal('  ## План:\n* Портал: ок'), true)
  assert.equal(planHasPortal('## План\n- [x] Портал: portal-sync'), true)
  assert.equal(planHasPortal('## План\n- [ ] Портал: portal-sync'), true)
  assert.equal(planHasPortal('## Проверки\n```\n## План\nПортал: пример\n```'), false)
  assert.equal(planHasPortal('## Проверки\n```\n~~~\n## План\nПортал: пример\n```'), false)
})

test('isCardText: handoff без шапки — не карточка, карточка с topic/date — да', () => {
  assert.equal(isCardText('Простыми словами: ок\n'), false)
  assert.equal(isCardText('---\ntopic: тест\n---\n# без date'), false)
  assert.equal(isCardText('---\ntopic: тест\ndate: 2026-12-27\n---\n# карточка'), true)
})
