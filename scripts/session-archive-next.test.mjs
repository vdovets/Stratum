import test from 'node:test'
import assert from 'node:assert/strict'
import { buildArchivePrompt, parseArgs, createNextSession, archiveNow } from './session-archive-next.mjs'

test('prompt points at handoff or safe default', () => {
  assert.equal(buildArchivePrompt('docs/sessions/2026-12-21-spiral-reconnect-next.md'), 'Прочитай docs/sessions/2026-12-21-spiral-reconnect-next.md и продолжай.')
  assert.match(buildArchivePrompt(), /AGENTS\.md/)
})

test('parseArgs validates session, delay and handoff boundary', () => {
  const o = parseArgs(['--session', 'session-abc-1', '--handoff', 'docs/sessions/2026-12-21-spiral-reconnect-next.md', '--delay', '5'])
  assert.equal(o.session, 'session-abc-1')
  assert.equal(o.delay, 5)
  assert.throws(() => parseArgs(['--session', 'bad id']), /неверный id/)
  assert.throws(() => parseArgs(['--delay', '-1']), /--delay/)
  assert.throws(() => parseArgs(['--handoff', '../etc/passwd.md']), /handoff только/)
})

test('createNextSession creates, prompts and schedules archive without archiving now', async () => {
  const calls = []
  const api = {
    createSession: async (req) => { calls.push(['create', req]); return { sessionId: 'session-new-1' } },
    rename: async (...a) => calls.push(['rename', ...a]),
    prompt: async (req) => calls.push(['prompt', req]),
    call: async (...a) => calls.push(['call', ...a]),
  }
  let scheduled
  const out = await createNextSession({
    api, sessionId: 'session-old-1', prompt: 'Прочитай docs/sessions/2026-12-21-spiral-reconnect-next.md и продолжай.', title: 'Продолжение',
    scheduleArchive: async (x) => { scheduled = x },
  })
  assert.equal(out.newSessionId, 'session-new-1')
  assert.equal(out.link, 'https://dsh.invalid/?session=session-new-1')
  assert.deepEqual(calls.map((x) => x[0]), ['create', 'rename', 'prompt'])
  assert.deepEqual(scheduled, { sessionId: 'session-old-1', delay: 15 })
  assert.equal(calls.some((x) => x[0] === 'call'), false)
  await assert.rejects(() => createNextSession({ api: { createSession: async () => ({}), prompt: async () => {} }, sessionId: 'session-old-1', scheduleArchive: async () => {} }), /не вернул/)
})

test('archiveNow delays then archives with stopActivity true', async () => {
  let slept = 0
  const calls = []
  const api = { call: async (...a) => calls.push(a) }
  const out = await archiveNow({ api, sessionId: 'session-old-1', delay: 2, sleep: async (ms) => { slept = ms } })
  assert.equal(slept, 2000)
  assert.equal(out.ok, true)
  assert.deepEqual(calls[0], ['workspace/archiveSession', { request: { sessionId: 'session-old-1', stopActivity: true } }])
})
