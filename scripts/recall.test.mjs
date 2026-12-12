import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import zlib from 'node:zlib'
import { buildCorpus, extractReplies, loadCorpus, queryCorpus, tokenize, snippet } from './recall.mjs'

const line = (obj) => JSON.stringify(obj)

function journal(events) {
  return zlib.zstdCompressSync(Buffer.from(events.map(line).join('\n')))
}

function fixtureHome() {
  const home = mkdtempSync(join(tmpdir(), 'recall-'))
  const dir = join(home, 'sessions', '--workspace--', 'session-aaa')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), journal([
    { type: 'user/message', time: Date.UTC(2026, 11, 10), data: { content: [{ type: 'text', text: 'Куда мы девали restic и как проверить восстановление?' }] } },
    { type: 'assistant/message', time: Date.UTC(2026, 11, 10), data: { content: [{ type: 'text', text: 'Restic лежит в /opt/backups, проверка — restic snapshots.' }] } },
    { type: 'tool/result', time: Date.UTC(2026, 11, 10), data: { content: [{ type: 'text', text: 'restic snapshots вывод' }] } },
    { type: 'user/message', time: Date.UTC(2026, 11, 11), data: { content: [{ type: 'text', text: 'Тарифы и лимиты: обычная реплика про портал' }] } },
    { type: 'user/message', time: Date.UTC(2026, 11, 11), data: { content: [{ type: 'text', text: 'мой password: hunter2 в чате' }] } },
  ]))
  return home
}

test('extractReplies: только реплики, без инструментов и секретов', () => {
  const raw = [
    line({ type: 'user/message', data: { content: [{ type: 'text', text: 'Вопрос про restic' }] } }),
    line({ type: 'assistant/message', data: { content: [{ type: 'text', text: 'Ответ про restic' }] } }),
    line({ type: 'tool/result', data: { content: [{ type: 'text', text: 'служебное' }] } }),
    line({ type: 'user/message', data: { content: [{ type: 'text', text: 'token: abcdef' }] } }),
    line({ type: 'user/message', data: { content: [{ type: 'text', text: '# AGENTS.md\nправила' }] } }),
  ].join('\n')
  const { kept, dropped } = extractReplies(raw, { session: 's' })
  assert.equal(kept.length, 2)
  assert.deepEqual(kept.map((k) => k.role), ['Q', 'A'])
  assert.equal(dropped.tools, 1)
  assert.equal(dropped.secrets, 1)
  assert.equal(dropped.seeds, 1)
})

test('buildCorpus: файл вне репозитория, права 600, ценности на месте', () => {
  const home = fixtureHome()
  const out = join(home, 'corpus.tsv')
  const res = buildCorpus({ home, out })
  assert.equal(res.replies, 3, 'вопрос, ответ и обычная реплика; инструмент и секрет — нет')
  const rows = loadCorpus(out)
  assert.ok(rows.some((r) => r.text.includes('restic')))
  assert.ok(!rows.some((r) => r.text.includes('hunter2')), 'секрет не попал в выжимку')
  assert.equal(statSync(out).mode & 0o777, 0o600)
})

test('queryCorpus: редкое слово выше общего, сниппет вокруг совпадения', () => {
  const rows = [
    { date: '2026-12-01', session: 'a', role: 'Q', text: 'разговор про портал и тарифы' },
    { date: '2026-12-02', session: 'b', role: 'Q', text: 'где лежит restic и как проверить' },
  ]
  const [best] = queryCorpus(rows, 'restic', { limit: 1 })
  assert.equal(best.session, 'b')
  assert.match(snippet(best), /restic/)
  assert.deepEqual(tokenize('куда мы девали'), ['девали'])
})
