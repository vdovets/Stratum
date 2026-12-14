/**
 * @file scripts/session-claim.test.mjs
 * @role Карта «кто что трогает»: заявка, пересечение, TTL, снятие.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { liveClaims, overlaps, overlap, claimsDir, notesForClaim } from './session-claim.mjs'

function rootWith(claims) {
  const root = mkdtempSync(join(tmpdir(), 'claims-'))
  mkdirSync(claimsDir(root), { recursive: true })
  for (const [id, claim] of Object.entries(claims)) {
    writeFileSync(join(claimsDir(root), id + '.json'), JSON.stringify(claim))
  }
  return root
}

test('пересечение путей: префикс в любую сторону', () => {
  assert.equal(overlaps('docs/portal/', 'docs/portal/bot-features.md'), true)
  assert.equal(overlaps('docs/portal', 'docs/portalx'), false)
  assert.equal(overlaps('scripts/a.mjs', 'scripts/b.mjs'), false)
  assert.equal(overlaps('scripts/', 'scripts'), true)
})

test('живая заявка видна, истёкшая — нет', () => {
  const now = Date.now()
  const root = rootWith({
    a: { session: 'a', topic: 'портал', paths: ['docs/portal/'], ts: now, ttl: 60 },
    b: { session: 'b', topic: 'старьё', paths: ['docs/'], ts: now - 61 * 60 * 1000, ttl: 60 },
  })
  const live = liveClaims({ root, now })
  assert.deepEqual(live.map((c) => c.id), ['a'])
})

test('чужая заявка ловится, своя — нет', () => {
  const now = Date.now()
  const root = rootWith({ other: { session: 'other', topic: 'бот', paths: ['projects/tgbridge/src/'], ts: now, ttl: 60 } })
  const claims = liveClaims({ root, now })
  assert.equal(overlap(['projects/tgbridge/src/ui.js'], claims).length, 1)
  assert.equal(overlap(['projects/tgbridge/src/ui.js'], claims, { session: 'other' }).length, 0)
  assert.equal(overlap(['docs/other.md'], claims).length, 0)
})

test('битый файл не роняет карту', () => {
  const root = rootWith({ good: { session: 'g', paths: ['docs/'], ts: Date.now(), ttl: 60 } })
  writeFileSync(join(claimsDir(root), 'broken.json'), '{не json')
  assert.equal(liveClaims({ root }).length, 1)
})

test('счётчик непрочитанных заметок: адресные, all, read и истёкшие', () => {
  const root = rootWith({ s1: { session: 's1', topic: 'т', paths: ['docs/'], ts: Date.now(), ttl: 60 } })
  const notes = join(root, '.cache', 'session-notes')
  mkdirSync(notes, { recursive: true })
  const now = Date.now()
  const write = (id, row) => writeFileSync(join(notes, id + '.json'), JSON.stringify(row))
  write('a', { id: 'a', to: 's1', text: 'x', read: false, ts: new Date(now).toISOString() })
  write('b', { id: 'b', to: 'all', text: 'y', read: false, ts: new Date(now).toISOString() })
  write('c', { id: 'c', to: 'other', text: 'z', read: false, ts: new Date(now).toISOString() })
  write('d', { id: 'd', to: 's1', text: 'r', read: true, ts: new Date(now).toISOString() })
  write('e', { id: 'e', to: 's1', text: 'old', read: false, ts: new Date(now).toISOString(), expires: new Date(now - 1000).toISOString() })
  assert.equal(notesForClaim({ session: 's1' }, { root, now }), 2)
})
