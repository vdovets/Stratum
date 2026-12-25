import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import zlib from 'node:zlib'
import { makeHandoff, summarizeSession, apply, VERSION, HANDOFF_AI_TIMEOUT_MS, HANDOFF_AI_NUM_PREDICT, polishHandoff, sessionBudget, FRESH_PROMPT_TOKENS, DEFAULT_CONTEXT_WINDOW, parseHandoffCard, readHandoff, buildSessionHandoff, slugifyTopic, deriveNextStep } from '../index.js'
import { checkCard } from '../../../scripts/check-session-card.mjs'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'handoff-'))
  mkdirSync(join(root, 'inbox', 'duty'), { recursive: true })
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'inbox', 'duty', 'ledger.md'), '- [ ] P2. Долг первый\n- [ ] P2. Долг второй\n')
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiHandoff: false }))
  const sessions = join(root, 'sessions')
  const dir = join(sessions, '--workspace--', 'session-abc123')
  mkdirSync(dir, { recursive: true })
  const lines = [
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Сделай проверку твиков' }] } },
    { type: 'request/header', data: { header: { tools: [] } } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Твики внедрены и проверены.' }] } } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n'
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(lines)))
  return { root, sessions }
}

test('summarizeSession: extracts last user/assistant and counters', () => {
  const { root, sessions } = setup()
  const file = join(sessions, '--workspace--', 'session-abc123', 'session.v4.jsonl.zstd')
  const s = summarizeSession(file)
  assert.equal(s.messages, 1)
  assert.equal(s.requests, 1)
  assert.match(s.users[0], /твиков/)
})

test('makeHandoff: docs/sessions card <=40 lines, prompt, debts, fields', async () => {
  const { root, sessions } = setup()
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false })
  assert.match(r.path, /^docs\/sessions\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/)
  assert.equal(r.target, 'docs')
  assert.ok(existsSync(join(root, r.path)))
  assert.match(r.prompt, /^Прочитай файл docs\/sessions\/[^ ]+\.md и продолжай$/)
  const text = readFileSync(join(root, r.path), 'utf8')
  assert.ok(r.lines <= 40)
  assert.match(text, /Долг первый/)
  for (const part of ['## Цель и контракт', '## Сделано', '## Ветка/PR', '## Следующий шаг', '## Не трогать', '## Проверки', '## Дифф', '## Сомнения', '## Публикация', '## Долги']) assert.ok(text.includes(part), part)
  assert.equal(r.restored.topic.length > 0, true)
  assert.equal(r.prompt.includes('//'), false)
})


test('route: make rejects bad session id', async () => {
  const routes = []
  const ctx = { connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } }, effect: (fn) => fn() }
  apply(ctx, { root: tmpdir(), sessionsDir: join(tmpdir(), 'none') })
  const make = routes.find((r) => r.path.endsWith('/make'))
  const res = await make.fetch(new Request('http://x/api/stratum-session-handoff/make', { method: 'POST', body: JSON.stringify({ sessionId: '../x' }) }))
  assert.equal(res.status, 400)
})


test('makeHandoff: local AI failure falls back fast and keeps prompt', async () => {
  const { root, sessions } = setup()
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiHandoff: true }))
  const start = Date.now()
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAiTimeoutMs: 100, ollamaUrl: 'http://127.0.0.1:9', localAiFetch: async () => { throw new Error('down') } })
  assert.equal(r.localAi.used, false)
  assert.equal(r.localAi.fallback, true)
  assert.match(r.prompt, /Прочитай/)
  assert.ok(Date.now() - start < 1500)
})


test('makeHandoff: galka off means no AI call and deterministic file', async () => {
  const { root, sessions } = setup()
  let called = 0
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAiFetch: async () => { called += 1; throw new Error('must not call') } })
  assert.equal(r.localAi.used, false)
  assert.equal(r.localAi.reason, 'disabled-by-toggle')
  assert.equal(called, 0)
  assert.match(r.prompt, /Прочитай/)
})


test('makeHandoff: local AI success replaces what-done line and stays <=40 lines', async () => {
  const { root, sessions } = setup()
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiHandoff: true }))
  const r = await makeHandoff({
    root, sessionsDir: sessions, sessionId: 'session-abc123', localAiTimeoutMs: 1000,
    localAiFetch: async () => ({ ok: true, json: async () => ({ message: { content: 'Кратко: твики проверены.' } }) }),
  })
  assert.equal(r.localAi.used, true)
  assert.equal(r.lines <= 40, true)
  const { readFileSync } = await import('node:fs')
  assert.match(readFileSync(join(root, r.path), 'utf8'), /Кратко: твики проверены/)
})

test('handoff AI defaults: version 0.2.7, 12s timeout and 80 tokens', async () => {
  const { root } = setup()
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiHandoff: true }))
  assert.equal(VERSION, '0.2.7')
  assert.equal(HANDOFF_AI_TIMEOUT_MS, 12000)
  assert.equal(HANDOFF_AI_NUM_PREDICT, 80)
  let body
  const r = await polishHandoff(root, 'просьба', 'ответ', { timeoutMs: 1000, fetchImpl: async (url, opts) => { body = JSON.parse(opts.body); return { ok: true, json: async () => ({ message: { content: 'Кратко.' } }) } } })
  assert.equal(r.ok, true)
  assert.equal(body.options.num_predict, 80)
})

test('summarizeSession: budget from usage and request/context', () => {
  const { sessions } = setup()
  const dir = join(sessions, '--workspace--', 'session-budget123')
  mkdirSync(dir, { recursive: true })
  const events = [
    { type: 'request/header', data: { header: { tools: [] } } },
    { type: 'request/context', data: { provider: 'deepseek-official', model: 'deepseek-flash', contextWindow: 100000 } },
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Собери бюджет' }] } },
    { type: 'assistant/message', data: { usage: { inputTokens: 10000, outputTokens: 300, cacheReadTokens: 60000, cacheWriteTokens: 0, totalTokens: 70300 }, message: { content: [{ type: 'text', text: 'Готово.' }] } } },
  ]
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(events.map((x) => JSON.stringify(x)).join('\n') + '\n')))
  const s = summarizeSession(join(dir, 'session.v4.jsonl.zstd'))
  assert.equal(s.pressure, 70000)
  assert.equal(s.contextWindow, 100000)
  assert.equal(s.contextPct, 70)
  assert.equal(s.cachePct, 85.7)
  assert.equal(s.savingsPerStep, 44000)
  assert.equal(s.savingsNext5, 220000)
  assert.equal(s.reminder, true)
  assert.equal(s.verdict, 'time')
  assert.equal(s.reason, 'context')
  assert.equal(s.thresholdPct, 65)
})

test('sessionBudget: thresholds 65% / 25 requests+80k / savings 60k', () => {
  assert.equal(FRESH_PROMPT_TOKENS, 26000)
  assert.equal(DEFAULT_CONTEXT_WINDOW, 1048576)
  assert.equal(sessionBudget({ usage: { inputTokens: 65000 }, contextWindow: 100000, requests: 1 }).reminder, true)
  assert.equal(sessionBudget({ usage: { inputTokens: 64000 }, contextWindow: 100000, requests: 1 }).reminder, false)
  const p80 = { inputTokens: 80000 }
  assert.equal(sessionBudget({ usage: p80, contextWindow: 1000000, requests: 25 }).reminder, true)
  assert.equal(sessionBudget({ usage: p80, contextWindow: 1000000, requests: 24 }).reminder, false)
  assert.equal(sessionBudget({ usage: { inputTokens: 86000 }, contextWindow: 1000000, requests: 1 }).reminder, true)
  assert.equal(sessionBudget({ usage: { inputTokens: 85000 }, contextWindow: 1000000, requests: 1 }).reminder, false)
  const empty = sessionBudget()
  assert.equal(empty.pressure, 0)
  assert.equal(empty.reminder, false)
  const at65 = sessionBudget({ usage: { inputTokens: 65000 }, contextWindow: 100000, requests: 1 })
  assert.equal(at65.verdict, 'time')
  assert.equal(at65.reason, 'context')
  const at64 = sessionBudget({ usage: { inputTokens: 64000 }, contextWindow: 100000, requests: 1 })
  assert.equal(at64.verdict, 'nudge')
  assert.equal(at64.reason, 'context-nudge')
  const big = sessionBudget({ usage: { inputTokens: 400000 }, contextWindow: 1000000, requests: 1 })
  assert.equal(big.verdict, 'time')
  assert.equal(big.reason, 'window-tokens')
  assert.equal(big.thresholdPct, 40)
  const bigSoft = sessionBudget({ usage: { inputTokens: 250000 }, contextWindow: 1000000, requests: 1 })
  assert.equal(bigSoft.verdict, 'nudge')
  assert.equal(bigSoft.reason, 'window-tokens-nudge')
  const saveOnly = sessionBudget({ usage: { inputTokens: 100000 }, contextWindow: 1000000, requests: 1 })
  assert.equal(saveOnly.verdict, 'savings')
  assert.equal(saveOnly.reminder, true)
})

test('state route: returns budget fields and reminder', async () => {
  const routes = []
  const ctx = { connection: { fetch: { register: (r) => { routes.push(r); return () => {} } } }, effect: (fn) => fn() }
  const { root, sessions } = setup()
  const dir = join(sessions, '--workspace--', 'session-budget321')
  mkdirSync(dir, { recursive: true })
  const events = [
    { type: 'request/context', data: { contextWindow: 1000000 } },
    { type: 'assistant/message', data: { usage: { inputTokens: 90000, cacheReadTokens: 0, cacheWriteTokens: 0 }, message: { content: [{ type: 'text', text: 'ok' }] } } },
  ]
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(events.map((x) => JSON.stringify(x)).join('\n') + '\n')))
  apply(ctx, { root, sessionsDir: sessions })
  const state = routes.find((r) => r.path.endsWith('/state'))
  const res = await state.fetch(new Request('http://x/api/stratum-session-handoff/state?session=session-budget321'))
  const j = await res.json()
  assert.equal(j.ok, true)
  assert.equal(j.pressure, 90000)
  assert.equal(j.contextPct, 9)
  assert.equal(j.savingsPerStep, 64000)
  assert.equal(j.savingsNext5, 320000)
  assert.equal(j.reminder, true)
  assert.equal(j.verdict, 'savings')
  assert.equal(j.thresholdPct, 40)
  assert.equal(j.nudge, false)
  assert.equal(j.metricSource, 'session-log-usage')
  assert.equal(j.tokenMeter, false)
})

test('клиентская рамка: полоска handoff и кольцо в одной строке', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(src.includes('пора переносить'))
  assert.ok(src.includes('data-handoff-bar'))
  assert.ok(src.includes('data-session-budget'))
  assert.ok(src.includes('попадание в кеш'))
  assert.ok(!src.includes('flex-wrap:wrap'))
  assert.ok(!src.includes('flex:1 1 100%'))
  assert.ok(src.includes("verdict === 'time'"))
})

test('makeHandoff: docs card restores state by file, passes check-session-card, no overwrite', async () => {
  const { root, sessions } = setup()
  const r1 = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false, topic: 'Проверка восстановления', next: 'Продолжить проверку' })
  const r2 = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false, topic: 'Проверка восстановления' })
  assert.notEqual(r1.path, r2.path)
  assert.match(r1.path, /^docs\/sessions\/\d{4}-\d{2}-\d{2}-proverka-vosstanovleniya\.md$/)
  const text = readFileSync(join(root, r1.path), 'utf8')
  assert.equal(text.split('\n').filter(Boolean).length <= 41, true)
  const cleanCard = buildSessionHandoff({ root, topic: 'Проверка скелета', goal: 'Цель', done: 'Сделано', next: 'Дальше', notTouch: 'Ничего не трогать', debts: [], date: '2026-12-21' })
  assert.deepEqual(checkCard(cleanCard, 'clean.md'), [])
  const back = readHandoff({ root, path: r1.path })
  assert.equal(back.topic, 'Проверка восстановления')
  assert.match(back.goal, /Сделай проверку твиков/)
  assert.match(back.done, /Твики внедрены/)
  assert.equal(back.next, 'Продолжить проверку')
  assert.match(back.notTouch, /Не менять набор/)
  assert.match(back.prompt, /^Прочитай файл docs\/sessions\/.+ и продолжай$/)
  assert.equal(slugifyTopic('Проверка темы'), 'proverka-temy')
  const parsed = parseHandoffCard(text)
  assert.equal(parsed.topic, 'Проверка восстановления')
  assert.equal(parsed.status, 'handoff')
})

test('makeHandoff: inbox target remains legacy path with absolute prompt', async () => {
  const { root, sessions } = setup()
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false, target: 'inbox' })
  assert.match(r.path, /^inbox\/handoff-.*\.md$/)
  assert.match(r.prompt, /Прочитай\s+\/\S*inbox\/handoff-/)
  assert.ok(r.lines <= 40)
})

test('summarizeSession: filters injected messages and treats compaction as handoff trigger', () => {
  const { sessions } = setup()
  const dir = join(sessions, '--workspace--', 'session-compact123')
  mkdirSync(dir, { recursive: true })
  const msg = (text, kind) => ({ type: 'user/message', ...(kind ? { source: { kind } } : {}), data: { content: [{ type: 'text', text }] } })
  const events = [
    msg('инструкции агента', 'agent-instructions'),
    msg('контекст времени', 'time-context'),
    msg('Первая просьба', 'user'),
    { type: 'turn/start' },
    { type: 'request/header', data: {} },
    { type: 'request/context', data: { contextWindow: 1048576 } },
    { type: 'assistant/message', data: { usage: { inputTokens: 1000, cacheReadTokens: 5000, cacheWriteTokens: 0, outputTokens: 100 }, message: { content: [{ type: 'text', text: 'Ответ 1' }] } } },
    msg('сводка сжатия', 'compact-checkpoint'),
    { type: 'turn/start' },
    { type: 'request/header', data: {} },
    msg('Вторая просьба', 'user'),
    { type: 'assistant/message', data: { usage: { inputTokens: 500, cacheReadTokens: 1000, cacheWriteTokens: 0, outputTokens: 100 }, message: { content: [{ type: 'text', text: 'Ответ 2' }] } } },
  ]
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(events.map((x) => JSON.stringify(x)).join('\n') + '\n')))
  const s = summarizeSession(join(dir, 'session.v4.jsonl.zstd'))
  assert.deepEqual(s.users, ['Первая просьба', 'Вторая просьба'])
  assert.equal(s.messages, 2)
  assert.match(s.title, /Первая просьба/)
  assert.equal(s.turns, 2)
  assert.equal(s.steps, 2)
  assert.equal(s.compactions, 1)
  assert.equal(s.compacted, true)
  assert.equal(s.reminder, true)
  assert.equal(s.verdict, 'time')
  assert.equal(s.reason, 'compacted')
  assert.equal(s.pressure, 1500)
})

test('sessionBudget: compaction stays a firm trigger even after context drops', () => {
  const compacted = sessionBudget({ usage: { inputTokens: 500 }, contextWindow: 1000000, requests: 27, compactions: 2 })
  assert.equal(compacted.compacted, true)
  assert.equal(compacted.compactions, 2)
  assert.equal(compacted.verdict, 'time')
  assert.equal(compacted.reason, 'compacted')
  assert.equal(compacted.reminder, true)
  const fresh = sessionBudget({ usage: { inputTokens: 500 }, contextWindow: 1000000, requests: 27, compactions: 0 })
  assert.equal(fresh.verdict, 'ok')
  assert.equal(fresh.reminder, false)
  const oneCompaction = sessionBudget({ usage: { inputTokens: 500 }, contextWindow: 1000000, requests: 1, compactions: 1 })
  assert.equal(oneCompaction.verdict, 'time')
  assert.equal(oneCompaction.reason, 'compacted')
})

test('makeHandoff: next step uses current session goal, not the oldest ledger debt', async () => {
  const { root, sessions } = setup()
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false })
  const back = readHandoff({ root, path: r.path })
  assert.doesNotMatch(back.next, /Долг первый/)
  assert.match(back.next, /Продолжить по цели сессии: Сделай проверку твиков/)
  assert.match(back.doubts, /Долг первый/)
})

test('deriveNextStep: explicit label in assistant reply wins over goal, explicit next wins over all', () => {
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Сделано.\n\n**Следующий шаг:** выложить в live' }), 'выложить в live')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '## Дальше\nПроверить кнопку' }), 'Проверить кнопку')
  assert.equal(deriveNextStep({ lastUser: 'Проверить механизм', lastAssistant: 'Работу остановил по блокировке' }), 'Продолжить по цели сессии: Проверить механизм')
  assert.equal(deriveNextStep({ lastUser: 'п', lastAssistant: '**Следующий шаг:** X', next: 'Явный шаг' }), 'Явный шаг')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Осталось два вопроса' }), 'Продолжить по цели сессии: просьба')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '- Осталось: проверить лог' }), 'проверить лог')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'TODO: проверить' }), 'проверить')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Next step: deploy' }), 'deploy')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Следующий шаг: старый\nтекст\n**Следующий шаг:** финал' }), 'финал')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Следующий шаг выполнен' }), 'Продолжить по цели сессии: просьба')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '**Следующий шаг:**\n**Выложить**' }), 'Выложить')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '1. **Следующий шаг:** выложить' }), 'выложить')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '✅ **Следующий шаг:** выложить' }), 'выложить')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: '**Следующий шаг:**\n\n**Не трогать:** X' }), 'Продолжить по цели сессии: просьба')
  assert.equal(deriveNextStep({ lastUser: 'просьба', lastAssistant: 'Дальше: первое\n\nСледующий шаг: второе' }), 'второе')
})

test('makeHandoff: reads next label beyond 1200 chars of the last answer', async () => {
  const { root, sessions } = setup()
  const dir = join(sessions, '--workspace--', 'session-longnext')
  mkdirSync(dir, { recursive: true })
  const long = 'x'.repeat(1400) + '\n**Следующий шаг:** выложить 0.2.7'
  const events = [
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Длинная задача' }] } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: long }] } } },
  ]
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(events.map((x) => JSON.stringify(x)).join('\n') + '\n')))
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-longnext', localAi: false })
  assert.equal(r.restored.next, 'выложить 0.2.7')
})

test('makeHandoff: skips short «продолжай» and keeps the real session goal', async () => {
  const { root, sessions } = setup()
  const dir = join(sessions, '--workspace--', 'session-continue')
  mkdirSync(dir, { recursive: true })
  const events = [
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Проверь механизм перехода' }] } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Проверил, нужно ещё.' }] } } },
    { type: 'user/message', data: { content: [{ type: 'text', text: 'продолжай' }] } },
  ]
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(events.map((x) => JSON.stringify(x)).join('\n') + '\n')))
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-continue', localAi: false })
  assert.equal(r.restored.next, 'Продолжить по цели сессии: Проверь механизм перехода')
  assert.match(r.restored.goal, /Проверь механизм перехода/)
})
