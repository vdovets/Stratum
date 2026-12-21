import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

function hookOf(root) {
  const handlers = []
  const ctx = { on: (event, fn, opts) => handlers.push({ event, fn, opts }), logger: {} }
  apply(ctx, { root })
  const h = handlers.find((x) => x.event === 'agent/pre-step')
  assert.ok(h)
  return h
}

const user = (text) => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const decisionFor = (u) => ({ kind: 'enter', messages: [u] })

test('noai hook: красное окно вставляется один раз и пишет состояние', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-noai-hook-'))
  const h = hookOf(root)
  assert.equal(h.opts.prepend, true)
  const u = user('Проверь ссылки и собери отчёт')
  const out = await h.fn({ messages: [u], signal: { aborted: false } }, async () => decisionFor(u))
  assert.equal(out.messages.length, 2)
  const notice = out.messages[1]
  assert.equal(notice.source.kind, 'no-ai-window')
  assert.match(notice.content[0].text, /КРАСНОЕ ОКНО/)
  assert.match(notice.content[0].text, /Без ИИ \(шаг\)/)
  const state = JSON.parse(readFileSync(join(root, 'var', 'no-ai', 'last.json'), 'utf8'))
  assert.equal(state.request, 'Проверь ссылки и собери отчёт')
})

test('noai hook: дедуп по source.kind — второй хук и повтор шага не дублируют', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-noai-dedup-'))
  const h = hookOf(root)
  const u = user('Продумай стратегию')
  const first = await h.fn({ messages: [u], signal: { aborted: false } }, async () => decisionFor(u))
  assert.equal(first.messages.length, 2)
  const second = await h.fn({ messages: [u], signal: { aborted: false } }, async () => first)
  assert.equal(second.messages.length, 2)
  const agent = {}
  const again = await h.fn({ agent, messages: [u], signal: { aborted: false } }, async () => decisionFor(u))
  assert.equal(again.messages.length, 2)
  const repeat = await h.fn({ agent, messages: [u], signal: { aborted: false } }, async () => decisionFor(u))
  assert.equal(repeat.messages.length, 1)
})

test('noai hook: subagent/reject/пустая просьба — без вставки; галка stepNoAiSummary off убирает напоминание', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-noai-skip-'))
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ stepNoAiSummary: false }))
  const h = hookOf(root)
  const u = user('Проверь ссылки и портал')
  const rejected = await h.fn({ messages: [u], signal: { aborted: false } }, async () => ({ kind: 'reject', messages: [u] }))
  assert.equal(rejected.kind, 'reject')
  const sub = await h.fn({ messages: [u], signal: { aborted: false }, agent: { session: { header: { meta: { origin: 'subagent', delegationDepth: 1 } } } } }, async () => decisionFor(u))
  assert.equal(sub.messages.length, 1)
  const noUser = await h.fn({ messages: [{ source: { kind: 'tool' } }], signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(noUser.messages.length, 0)
  const out = await h.fn({ messages: [u], signal: { aborted: false } }, async () => decisionFor(u))
  assert.equal(out.messages.length, 2)
  assert.doesNotMatch(out.messages[1].content[0].text, /Без ИИ \(шаг\)/)
})
