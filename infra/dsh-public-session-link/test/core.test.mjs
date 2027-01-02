import test from 'node:test'
import assert from 'node:assert/strict'
import {
  publicBase,
  validSessionId,
  validToken,
  normalizeTtl,
  snapshotArgs,
  linkOf,
  publicItem,
  DEFAULT_BASE,
  DEFAULT_TTL_HOURS,
} from '../core.mjs'

test('validSessionId accepts real ids and rejects weird input', () => {
  assert.equal(validSessionId('session-a48c4326-8c4a-46fd-90dc-04e728b0bb75'), true)
  assert.equal(validSessionId('cf070075-8372-4a43-b420-1ad4bcf6682f'), true)
  assert.equal(validSessionId('short'), false)
  assert.equal(validSessionId('has space here'), false)
  assert.equal(validSessionId('x;rm -rf /'), false)
  assert.equal(validSessionId(42), false)
})

test('validToken checks capability token format', () => {
  assert.equal(validToken('a'.repeat(24)), true)
  assert.equal(validToken('short'), false)
  assert.equal(validToken('../etc/passwd'), false)
})

test('normalizeTtl clamps and defaults', () => {
  assert.equal(normalizeTtl(undefined), DEFAULT_TTL_HOURS)
  assert.equal(normalizeTtl('abc'), DEFAULT_TTL_HOURS)
  assert.equal(normalizeTtl(0), 1)
  assert.equal(normalizeTtl(9999), 720)
  assert.equal(normalizeTtl('24'), 24)
})

test('snapshotArgs builds generator args and trims title', () => {
  const args = snapshotArgs({ sessionId: 'session-12345678', ttlHours: 24, title: '  Мой заголовок  ' })
  assert.deepEqual(args, ['--session', 'session-12345678', '--json', '--ttl-hours', '24', '--title', 'Мой заголовок'])
  assert.deepEqual(snapshotArgs({ sessionId: 'session-12345678' }), [
    '--session', 'session-12345678', '--json', '--ttl-hours', String(DEFAULT_TTL_HOURS),
  ])
})

test('publicBase normalizes slash and honors config', () => {
  assert.equal(publicBase({ baseUrl: 'https://x.example/p' }), 'https://x.example/p/')
  assert.equal(publicBase({ baseUrl: 'https://x.example/p/' }), 'https://x.example/p/')
  assert.equal(publicBase({}), DEFAULT_BASE)
})

test('linkOf and publicItem produce HTML/TXT links and active flag', () => {
  const now = 1_000_000
  const base = 'https://x.example/public/'
  const meta = { token: 't'.repeat(20), sessionId: 'session-12345678', title: 'T', messages: 5, expiresAt: now + 1000 }
  assert.equal(linkOf(base, meta.token), 'https://x.example/public/' + 't'.repeat(20))
  assert.equal(linkOf(base, meta.token, true), 'https://x.example/public/' + 't'.repeat(20) + '.txt')
  const item = publicItem(meta, base, now)
  assert.equal(item.active, true)
  assert.equal(item.messages, 5)
  assert.equal(publicItem({ ...meta, expiresAt: now - 1 }, base, now).active, false)
})
