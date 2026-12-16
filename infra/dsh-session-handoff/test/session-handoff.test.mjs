import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import zlib from 'node:zlib'
import { makeHandoff, summarizeSession, apply } from '../index.js'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'handoff-'))
  mkdirSync(join(root, 'inbox', 'duty'), { recursive: true })
  writeFileSync(join(root, 'inbox', 'duty', 'ledger.md'), '- [ ] P2. Долг первый\n- [ ] P2. Долг второй\n')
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

test('makeHandoff: writes <=40 lines with prompt and debts', () => {
  const { root, sessions } = setup()
  const r = makeHandoff({ root, sessionsDir: sessions, sessionId: 'session-abc123' })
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
