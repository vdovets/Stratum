import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyRequest, buildWindow, formatWindow } from '../core.mjs'
import { apply } from '../index.js'

test('classify: механика без ИИ, суждение — ИИ, смесь — частично', () => {
  assert.equal(classifyRequest('Проверь ссылки и собери отчёт'), 'без ИИ')
  assert.equal(classifyRequest('Продумай стратегию'), 'нужен ИИ')
  assert.equal(classifyRequest('Проверь файлы и предложи улучшение'), 'частично')
  assert.equal(classifyRequest('Привет'), 'не определено')
})

test('buildWindow: поля и стоимость из переданной базы', () => {
  const w = buildWindow('Проверь ссылки и портал', { avgPrompt: 345779 })
  assert.equal(w.verdict, 'без ИИ')
  assert.match(w.cost, /0 токенов модели/)
  assert.match(w.cost, /345 779/)
  assert.match(w.maxWithoutAi, /links-check\.mjs/)
  const text = formatWindow(w)
  assert.match(text, /КРАСНОЕ ОКНО/)
  assert.match(text, /Максимально без ИИ/)
})


test('auto hook: injects red-window notice for a user message, not twice in decision', async () => {
  const handlers = []
  const ctx = { on: (event, fn, opts) => handlers.push({ event, fn, opts }), logger: {} }
  apply(ctx, { root: mkdtempSync(join(tmpdir(), 'no-ai-')) })
  const h = handlers.find((x) => x.event === 'agent/pre-step')
  assert.ok(h)
  assert.equal(h.opts.prepend, true)
  const user = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Проверь ссылки и собери отчёт' }] }
  const decision = { kind: 'enter', messages: [user] }
  const out = await h.fn({ messages: [user], signal: { aborted: false } }, async () => decision)
  assert.equal(out.messages.length, 2)
  assert.equal(out.messages[1].source.kind, 'no-ai-window')
  assert.match(out.messages[1].content[0].text, /КРАСНОЕ ОКНО/)
  assert.match(out.messages[1].content[0].text, /Без ИИ \(шаг\)/)
  assert.equal(out.messages[1].role, 'user')
  const rejected = await h.fn({ messages: [user], signal: { aborted: false } }, async () => ({ kind: 'reject' }))
  assert.equal(rejected.kind, 'reject')
  const noUser = await h.fn({ messages: [{ source: { kind: 'tool' } }], signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(noUser.messages.length, 0)
  const sub = await h.fn({ messages: [user], signal: { aborted: false }, agent: { session: { header: { meta: { origin: 'subagent', delegationDepth: 1 } } } } }, async () => decision)
  assert.equal(sub.messages.length, 1)
})

test('твик stepNoAiSummary: выключен — без напоминания «Без ИИ (шаг)»', async () => {
  const root = mkdtempSync(join(tmpdir(), 'no-ai-'))
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ stepNoAiSummary: false }))
  const handlers = []
  const ctx = { on: (event, fn, opts) => handlers.push({ event, fn, opts }), logger: {} }
  apply(ctx, { root })
  const h = handlers.find((x) => x.event === 'agent/pre-step')
  const user = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Проверь ссылки' }] }
  const out = await h.fn({ messages: [user], signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [user] }))
  assert.match(out.messages[1].content[0].text, /КРАСНОЕ ОКНО/)
  assert.doesNotMatch(out.messages[1].content[0].text, /Без ИИ \(шаг\)/)
})

test('buildWindow: старт сессии и средний запрос — разные числа', () => {
  const w = buildWindow('Проверь ссылки', { avgPrompt: 345779, newSessionPrompt: 8552 })
  assert.match(w.cost, /старт новой сессии DSH: ≈8 552/)
  assert.match(w.cost, /средний запрос за 14 дн\.: ≈345 779/)
})

test('auto hook: то же сообщение пользователя не получает второе окно на следующем шаге', async () => {
  const handlers = []
  const ctx = { on: (event, fn, opts) => handlers.push({ event, fn, opts }), logger: {} }
  apply(ctx, { root: mkdtempSync(join(tmpdir(), 'no-ai-')) })
  const h = handlers.find((x) => x.event === 'agent/pre-step')
  const agent = {}
  const user = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Проверь ссылки' }] }
  const decision = { kind: 'enter', messages: [user] }
  const first = await h.fn({ agent, messages: [user], signal: { aborted: false } }, async () => decision)
  assert.equal(first.messages.length, 2)
  const second = await h.fn({ agent, messages: [user], signal: { aborted: false } }, async () => decision)
  assert.equal(second.messages.length, 1, 'повторная вставка на том же сообщении')
  const other = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Проверь файлы' }] }
  const third = await h.fn({ agent, messages: [other], signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [other] }))
  assert.equal(third.messages.length, 2)
})
