import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import zlib from 'node:zlib'
import { main, buildCorpus, countBlocks, extractReplies, loadCorpus, queryCorpus, tokenize, snippet } from './recall.mjs'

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
  assert.equal(kept.length, 3, 'секретная реплика остаётся, но со скрытым значением')
  assert.deepEqual(kept.map((k) => k.role), ['Q', 'A', 'Q'])
  assert.ok(kept[2].text.includes('«скрыто»'))
  assert.ok(!kept[2].text.includes('abcdef'))
  assert.equal(dropped.tools, 1)
  assert.equal(dropped.secrets, 1)
  assert.equal(dropped.seeds, 1)
})

test('buildCorpus: файл вне репозитория, права 600, ценности на месте', () => {
  const home = fixtureHome()
  const out = join(home, 'corpus.tsv')
  const res = buildCorpus({ home, out })
  assert.equal(res.replies, 4, 'все реплики, кроме инструмента; секрет замаскирован')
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

test('redact: кириллица, DSN и присваивание не утекают', () => {
  const raw = [
    line({ type: 'user/message', data: { content: [{ type: 'text', text: 'пароль приложения qwerty123 лежит здесь' }] } }),
    line({ type: 'user/message', data: { content: [{ type: 'text', text: 'строка postgres://user:secret@db:5432/x не для чата' }] } }),
    line({ type: 'user/message', data: { content: [{ type: 'text', text: 'обсудим политику secret и ротацию' }] } }),
  ].join('\n')
  const { kept } = extractReplies(raw, { session: 's' })
  assert.equal(kept.length, 3)
  assert.ok(!kept.some((k) => k.text.includes('qwerty123')), 'кириллический маркер замаскирован')
  assert.ok(!kept.some((k) => k.text.includes('user:secret@')), 'DSN замаскирован')
  assert.ok(kept.some((k) => k.text.includes('ротацию')), 'тема не потеряна')
})

test('buildCorpus: слово за 1200-м символом находится', () => {
  const home = mkdtempSync(join(tmpdir(), 'recall-long-'))
  const dir = join(home, 'sessions', 'w', 'session-long')
  mkdirSync(dir, { recursive: true })
  const filler = 'слово '.repeat(300)
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), journal([
    { type: 'assistant/message', time: Date.UTC(2026, 11, 12), data: { content: [{ type: 'text', text: filler + 'уникальныйтермин в конце' }] } },
  ]))
  const out = join(home, 'corpus.tsv')
  buildCorpus({ home, out })
  const rows = loadCorpus(out)
  assert.ok(rows[0].text.includes('уникальныйтермин'))
  assert.equal(queryCorpus(rows, 'уникальныйтермин', { limit: 1 }).length, 1)
})

test('countBlocks: шаги, реплики, «Простыми словами» и проверка каждой видимой реплики', () => {
  const events = [
    ...Array.from({ length: 45 }, () => ({ type: 'step/start', time: Date.UTC(2026, 11, 13) })),
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Привет, сделай бэкап' }] } },
    { type: 'user/message', data: { content: [{ type: 'tool_result', text: 'служебное' }] } },
    { type: 'assistant/message', data: { turn: 1, content: [{ type: 'text', text: 'Готово.\nПростыми словами: бэкап уехал.\nБез ИИ: скриптом.' }] } },
    { type: 'turn/start', data: { turn: 2 } },
    { type: 'assistant/message', data: { turn: 2, content: [{ type: 'text', text: 'Шаги без строки.' }] } },
    { type: 'turn/start', data: { turn: 3 } },
    { type: 'assistant/message', data: { turn: 3, content: [{ type: 'text', text: 'ок' }] } },
  ].map(line).join('\n')
  const res = countBlocks(events)
  assert.equal(res.steps, 45)
  assert.equal(res.replies, 1)
  assert.equal(res.blocks, 1)
  assert.equal(res.visibleReplies, 2)
  assert.equal(res.unchecked.length, 1)
  assert.equal(res.unchecked[0].turn, 2)
  assert.deepEqual(res.unchecked[0].missing, ['Простыми словами', 'Без ИИ'])
})
test('main --blocks: длинная сессия без строки даёт код 1, со строкой — 0', () => {
  const home = mkdtempSync(join(tmpdir(), 'recall-blocks-'))
  const dir = join(home, 'sessions', 'w', 'session-blocks')
  mkdirSync(dir, { recursive: true })
  const steps = Array.from({ length: 45 }, () => ({ type: 'step/start', time: Date.UTC(2026, 11, 13) }))
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), journal([
    ...steps,
    { type: 'user/message', data: { content: [{ type: 'text', text: 'вопрос' }] } },
    { type: 'assistant/message', data: { content: [{ type: 'text', text: 'ответ без строки' }] } },
  ]))
  assert.equal(main(['--blocks', '--home', home]), 1)
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), journal([
    ...steps,
    { type: 'assistant/message', data: { content: [{ type: 'text', text: 'Простыми словами: коротко.' }] } },
  ]))
  assert.equal(main(['--blocks', '--home', home]), 1, 'без «Без ИИ» — нарушение')
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), journal([
    ...steps,
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'assistant/message', data: { content: [{ type: 'text', text: 'Простыми словами: коротко.\nБез ИИ: скриптом.' }] } },
    { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    { type: 'turn/start', data: { turn: 2 } },
    { type: 'assistant/message', data: { content: [{ type: 'text', text: 'прерванный черновик без пары' }] } },
    { type: 'turn/end', data: { turn: 2, reason: { kind: 'interrupted' } } },
  ]))
  assert.equal(main(['--blocks', '--home', home]), 0, 'прерванный ход не считается итогом')
})
