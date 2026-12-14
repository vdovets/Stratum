/**
 * @file scripts/session-note.test.mjs
 * @role Заметки между сессиями: адресность, прочтение, секреты, TTL.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const CLI = new URL('./session-note.mjs', import.meta.url).pathname

function run(args, options = {}) {
  return execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', ...options })
}

test('заметка адресована и читается только получателем', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  const out = run(['write', '--to', 's1', '--topic', '1.28.0', '--text', 'проверь события', '--root', root])
  assert.match(out, /s1/)
  assert.match(run(['read', '--to', 's1', '--root', root]), /проверь события/)
  const events = readFileSync(join(root, 'var', 'spiral', 'events.jsonl'), 'utf8')
  assert.match(events, /note\.sent/)
  assert.equal(events.includes('проверь события'), false)
  assert.equal(run(['read', '--to', 's2', '--quiet', '--root', root]), '')
})

test('широковещательная заметка видна всем', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  run(['write', '--to', 'all', '--topic', '1.28.0', '--text', 'общая', '--root', root])
  assert.match(run(['read', '--to', 's1', '--root', root]), /общая/)
  assert.match(run(['read', '--to', 's2', '--root', root]), /общая/)
})

test('ack скрывает заметку', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  run(['write', '--to', 's1', '--topic', 't', '--text', 'прочитать', '--root', root])
  const first = run(['read', '--to', 's1', '--ack', '--root', root])
  assert.match(first, /прочитать/)
  assert.match(readFileSync(join(root, 'var', 'spiral', 'events.jsonl'), 'utf8'), /note\.read/)
  assert.equal(run(['read', '--to', 's1', '--quiet', '--root', root]), '')
})

test('секрет не пишется', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  const result = spawnSync(process.execPath, [CLI, 'write', '--to', 's1', '--text', 'password=abc', '--root', root], { encoding: 'utf8' })
  assert.equal(result.status, 2)
  assert.match(result.stderr, /секрет/)
})

test('истёкшая заметка не видна', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  run(['write', '--to', 's1', '--text', 'старое', '--ttl-hours', '-1', '--root', root])
  assert.equal(run(['read', '--to', 's1', '--quiet', '--root', root]), '')
})

test('токен GitHub не пишется', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-'))
  const result = spawnSync(process.execPath, [CLI, 'write', '--to', 's1', '--text', 'ghp_' + 'A'.repeat(24), '--root', root], { encoding: 'utf8' })
  assert.equal(result.status, 2)
  assert.match(result.stderr, /секрет/)
})
