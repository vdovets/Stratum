import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import zlib from 'node:zlib'
import { makeHandoff, summarizeSession, apply, VERSION, HANDOFF_AI_TIMEOUT_MS, HANDOFF_AI_NUM_PREDICT, polishHandoff } from '../index.js'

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

test('makeHandoff: writes <=40 lines with prompt and debts', async () => {
  const { root, sessions } = setup()
  const r = await makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123', localAi: false })
  assert.match(r.path, /^inbox\/handoff-.*\.md$/)
  assert.ok(existsSync(join(root, r.path)))
  assert.match(r.prompt, /Прочитай\s+\/\S*inbox\/handoff-/)
  const text = readFileSync(join(root, r.path), 'utf8')
  assert.ok(r.lines <= 40)
  assert.match(text, /Долг первый/)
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

test('handoff AI defaults: version 0.2.1, 12s timeout and 80 tokens', async () => {
  const { root } = setup()
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiHandoff: true }))
  assert.equal(VERSION, '0.2.1')
  assert.equal(HANDOFF_AI_TIMEOUT_MS, 12000)
  assert.equal(HANDOFF_AI_NUM_PREDICT, 80)
  let body
  const r = await polishHandoff(root, 'просьба', 'ответ', { timeoutMs: 1000, fetchImpl: async (url, opts) => { body = JSON.parse(opts.body); return { ok: true, json: async () => ({ message: { content: 'Кратко.' } }) } } })
  assert.equal(r.ok, true)
  assert.equal(body.options.num_predict, 80)
})
