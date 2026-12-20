import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LIMITS, parseCard, deriveState, buildInventory, adviceQueue, wipVerdict,
  questionState, addQuestion, answerQuestion, loadQuestions, formatQuestion,
  triggerQuestions, runAutopilot, fetchOpenPrs,
} from './session-dispatcher.mjs'
import { parseDebts, validateDebts } from './lib/session-debts.mjs'

const DAY = 86400000
const NOW = Date.parse('2026-12-18T12:00:00Z')

const card = (front = {}, tail = '') => `---
topic: Тема
branch: feat/x-1
worktree: .worktrees/x-1
pr: —
status: в работе
date: 2026-12-18
guards: pending
${Object.entries(front).map(([k, v]) => `${k}: ${v}`).join('\n')}
---
# Карточка
${tail}
`

test('parseDebts: пункт с исходом распознаётся, без исхода — открыт', () => {
  const text = `## Долги

1. **Долг:** доделать отчёт — решён: docs/reports/2026-12-18-session-inventory.md
2. **Развилка:** A или B — перенесён: docs/sessions/2026-12-18-x.md
3. **Вопрос:** чего не хватает — без ответа нельзя продолжить.
`
  const parsed = parseDebts(text)
  assert.equal(parsed.present, true)
  assert.equal(parsed.items.length, 3)
  assert.deepEqual(parsed.items.map((i) => i.outcome), ['решён', 'перенесён', null])
  assert.equal(parsed.open.length, 1)
  const verdict = validateDebts(text, { today: '2026-12-18' })
  assert.equal(verdict.ok, false)
  assert.match(verdict.errors.join(' '), /долг без исхода/)
})

test('validateDebts: «нет» без проверки — отказ, с проверкой и датой — ок', () => {
  const bare = '## Долги\n\n- нет\n'
  assert.match(validateDebts(bare, { today: '2026-12-18' }).errors.join(' '), /проверено/)
  const checked = '## Долги\n\n- нет\n\nпроверено: скрипт session-dispatcher, 2026-12-18, открытых пунктов нет\n'
  assert.deepEqual(validateDebts(checked, { today: '2026-12-18' }).errors, [])
})

test('validateDebts: допущение с датой проверки; просроченное — ошибка', () => {
  const text = (date) => `## Долги\n\n1. **Долг:** ждём прод — допущение: принято, работа продолжена, проверка ${date}\n`
  assert.deepEqual(validateDebts(text('2026-12-20'), { today: '2026-12-18' }).errors, [])
  assert.match(validateDebts(text('2026-12-01'), { today: '2026-12-18' }).errors.join(' '), /просрочено/)
})

test('validateDebts: исходы проверяют ссылку, перенос и причину отказа', () => {
  const bad = '## Долги\n\n1. Долг — решён: сделано\n2. Долг — перенесён: позже\n3. Долг — отклонён: нет\n'
  const errors = validateDebts(bad, { today: '2026-12-18' }).errors.join(' | ')
  assert.match(errors, /решён.*без ссылки/i)
  assert.match(errors, /перенесён.*без карточки\/T-ID/i)
  assert.match(errors, /отклонён.*кем\/почему/i)
  const ok = '## Долги\n\n1. Долг — решён: PR #123\n2. Долг — перенесён: T-456\n3. Долг — отклонён: владелец, не нужно\n'
  assert.deepEqual(validateDebts(ok, { today: '2026-12-18' }).errors, [])
})

test('parseCard: state и last-touched, вывод состояния из старого status', () => {
  const c = parseCard(card({ state: 'ready', 'last-touched': '2026-12-18' }), 'docs/sessions/a.md')
  assert.equal(c.state, 'ready')
  assert.equal(c.lastTouched, '2026-12-18')
  assert.equal(c.debts.present, false)
  assert.equal(deriveState({ status: 'влито' }), 'archived')
  assert.equal(deriveState({ status: 'выложено 1.23.3, 1.23.4 в PR' }), 'archived')
  assert.equal(deriveState({ status: 'готово' }), 'archived')
  assert.equal(deriveState({ status: 'завершена' }), 'archived')
  assert.equal(deriveState({ status: 'всё влито; портал 1.37.1 выложен' }), 'archived')
  assert.equal(deriveState({ status: '' }), 'archived')
  assert.equal(deriveState({}), 'archived')
  assert.equal(deriveState({ status: 'ждёт ревью' }), 'ready')
  assert.equal(deriveState({ status: 'handoff' }), 'parked')
  assert.equal(deriveState({ status: 'припарковано' }), 'parked')
  assert.equal(deriveState({ status: 'в работе' }), 'active')
  assert.equal(deriveState({ state: 'parked', status: 'в работе' }), 'parked')
})

test('wipVerdict: 3 PR или 4 claim → нарушение; норма → ок', () => {
  assert.equal(wipVerdict({ openPrs: 3, claims: 1, questions: 0 }).ok, false)
  assert.equal(wipVerdict({ openPrs: 1, claims: 4, questions: 0 }).ok, false)
  assert.equal(wipVerdict({ openPrs: 1, claims: 1, questions: 6 }).ok, false)
  const ok = wipVerdict({ openPrs: LIMITS.openPrs, claims: LIMITS.activeClaims, questions: LIMITS.openQuestions })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.violations, [])
})

test('buildInventory: карточка сопоставляется с PR и claim, PR без карточки виден', () => {
  const cards = [parseCard(card({ pr: '#42' }), 'docs/sessions/a.md'), parseCard(card({ branch: 'feat/y-2' }, '## Долги\n\n- нет\n'), 'docs/sessions/b.md')]
  const prs = [{ number: 42, branch: 'feat/x-1', checks: 'success', review: 'approved', title: 'x' }]
  const claims = [{ id: 's-1', session: '', topic: 'Тема' }]
  const worktrees = [{ path: '/repo/.worktrees/x-1' }]
  const { summary, rows } = buildInventory({ cards, claims, worktrees, prs, now: NOW })
  assert.equal(summary.cards, 2)
  assert.equal(rows[0].prInfo.number, 42)
  assert.deepEqual(rows[0].claim, ['s-1'])
  assert.equal(rows[0].worktreeExists, true)
  const { rows: onlyPr } = buildInventory({ cards: [], prs, now: NOW })
  assert.equal(onlyPr[0].cardMissing, true)
})

test('adviceQueue: разблокирующее → ready → старейший active → stale; заморозка вопроса', () => {
  const rows = [
    { file: 'docs/sessions/unblock.md', state: 'active', lastTouched: '2026-12-18', prInfo: { number: 1, checks: 'success', review: 'approved' } },
    { file: 'docs/sessions/ready.md', state: 'active', lastTouched: '2026-12-18', prInfo: { number: 2, checks: 'success', review: 'none' } },
    { file: 'docs/sessions/active-old.md', state: 'active', lastTouched: '2026-12-17', prInfo: null },
    { file: 'docs/sessions/active-new.md', state: 'active', lastTouched: '2026-12-18', prInfo: null },
    { file: 'docs/sessions/stale.md', state: 'active', lastTouched: '2026-12-10', prInfo: null },
    { file: 'docs/sessions/parked.md', state: 'parked', lastTouched: '2026-12-18', prInfo: null },
    { file: 'docs/sessions/arch.md', state: 'archived', lastTouched: '2026-12-18', prInfo: null },
    { file: 'docs/sessions/frozen.md', state: 'active', lastTouched: '2026-12-18', prInfo: null },
  ]
  const questions = [{ id: 'q1', status: 'open', createdAt: new Date(NOW - 5 * DAY).toISOString(), ttlDays: 3, dependsOn: ['docs/sessions/frozen.md'] }]
  const queue = adviceQueue(rows, { now: NOW, questions })
  const kinds = queue.map((item) => item.kind)
  assert.equal(kinds[0], 'unblock')
  assert.equal(kinds[1], 'ready')
  const active = queue.filter((item) => item.kind === 'active').map((item) => item.file)
  assert.deepEqual(active, ['docs/sessions/active-old.md', 'docs/sessions/active-new.md'])
  assert.ok(queue.some((item) => item.kind === 'stale' && item.file === 'docs/sessions/stale.md'))
  assert.ok(queue.some((item) => item.kind === 'stale' && item.file === 'docs/sessions/parked.md'))
  assert.ok(!queue.some((item) => item.file === 'docs/sessions/arch.md'))
  assert.equal(queue[queue.length - 1].kind, 'frozen')
  assert.ok(queue.every((item) => item.reason && item.reason.length > 10), 'у каждого шага есть объяснение')
})

test('questions: лимит 5 открытых, TTL 3 дня, ответ закрывает вопрос', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-'))
  try {
    for (let i = 0; i < 5; i += 1) {
      const r = addQuestion(dir, { text: 'вопрос ' + i, card: 'docs/sessions/a.md' }, { now: NOW })
      assert.equal(r.ok, true)
    }
    const sixth = addQuestion(dir, { text: 'шестой' }, { now: NOW })
    assert.equal(sixth.ok, false)
    assert.match(sixth.error, /лимит 5/)
    const list = loadQuestions(dir)
    assert.equal(questionState(list[0], NOW), 'open')
    assert.equal(questionState(list[0], NOW + 4 * DAY), 'expired')
    const answered = answerQuestion(dir, list[0].id, 'делаем A', { now: NOW })
    assert.equal(answered.ok, true)
    assert.equal(questionState(answered.question, NOW + 4 * DAY), 'answered')
    const free = addQuestion(dir, { text: 'новый' }, { now: NOW + 4 * DAY })
    assert.equal(free.ok, true)
    const rendered = formatQuestion({ text: 'A или B?', context: 'контекст', options: ['A', 'B'], recommendation: 'A', card: 'docs/sessions/a.md' })
    assert.ok(rendered.length <= 10)
    assert.match(rendered[0], /^\*\*Развилка:\*\*/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('triggerQuestions: схема, контракты, зависимости, удаление, секреты', () => {
  const hits = triggerQuestions([
    'M projects/x/schema.json', 'M package.json', 'D docs/old.md', 'M secrets/gh-token', 'M scripts/api/handler.mjs',
  ])
  const names = new Set(hits.map((hit) => hit.trigger))
  for (const name of ['схема', 'зависимости', 'удаление файлов', 'секреты', 'публичные контракты']) {
    assert.ok(names.has(name), 'нет триггера ' + name)
  }
  assert.deepEqual(triggerQuestions(['M docs/readme.md']), [])
})

test('runAutopilot: при недоступном headless — dry-run с записью в отчёт', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-run-'))
  try {
    const queue = [{ file: 'docs/sessions/a.md', kind: 'ready' }]
    const result = runAutopilot({ root: dir, now: NOW, queue, ready: { ok: false, reason: 'EACCES: профиль недоступен' } })
    assert.equal(result.mode, 'dry-run')
    assert.match(result.prompt, /^прочитай файл docs\/sessions\/a\.md и продолжай$/)
    const log = JSON.parse(readFileSync(join(dir, '.cache', 'dispatcher', 'run.jsonl'), 'utf8').trim())
    assert.equal(log.mode, 'dry-run')
    assert.match(log.reason, /EACCES/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runAutopilot: один вызов headless на единицу с промтом «прочитай файл X и продолжай»', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-run2-'))
  const calls = []
  try {
    const queue = [{ file: 'docs/sessions/a.md', kind: 'ready' }]
    const spawnImpl = (cmd, args) => { calls.push([cmd, args]); return { status: 0 } }
    const result = runAutopilot({ root: dir, now: NOW, queue, ready: { ok: true }, spawnImpl })
    assert.equal(result.mode, 'ran')
    assert.equal(calls.filter((c) => c[0] === 'dsh').length, 1)
    assert.deepEqual(calls.find((c) => c[0] === 'dsh')[1], ['headless', 'прочитай файл docs/sessions/a.md и продолжай'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fetchOpenPrs: 3 PR → проверки зелёные и ревью читаются; без токена — предупреждение', async () => {
  const noToken = await fetchOpenPrs('/repo', { token: '', slug: { owner: 'o', repo: 'r' } })
  assert.equal(noToken.ok, false)
  assert.match(noToken.reason, /gh-token|токен/)
  const responses = {
    '/repos/o/r/pulls?state=open&per_page=100': [{ number: 7, title: 'x', head: { ref: 'feat/a', sha: 'sha1' }, html_url: 'u', created_at: '2026-12-17T00:00:00Z' }],
    '/repos/o/r/commits/sha1/check-runs?per_page=100': { check_runs: [{ status: 'completed', conclusion: 'success' }] },
    '/repos/o/r/pulls/7/reviews?per_page=100': [{ state: 'APPROVED' }],
  }
  const fetchImpl = async (url) => ({ ok: true, json: async () => responses[new URL(url).pathname + new URL(url).search] })
  const ok = await fetchOpenPrs('/repo', { token: 'x', slug: { owner: 'o', repo: 'r' }, apiBase: 'https://api.test', fetchImpl })
  assert.equal(ok.ok, true)
  assert.equal(ok.prs[0].checks, 'success')
  assert.equal(ok.prs[0].review, 'approved')
})
