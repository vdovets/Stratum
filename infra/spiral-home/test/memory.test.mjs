import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { memorySnapshot } from '../memory.mjs'

const sha1 = (text) => createHash('sha1').update(text).digest('hex')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-memory-'))
  const docs = join(root, 'docs')
  mkdirSync(join(docs, 'spiral'), { recursive: true })
  mkdirSync(join(root, '.cache'), { recursive: true })
  mkdirSync(join(root, 'var', 'state'), { recursive: true })
  const a = '# A\nтекст\n'
  const b = '# B\nтекст\n'
  writeFileSync(join(docs, 'a.md'), a)
  writeFileSync(join(docs, 'b.md'), b)
  const map = [
    '<!-- map:start -->',
    '| Документ | О чём | Ключевые слова | Разделы |',
    '|---|---|---|---|',
    '| `docs/a.md` | A | a | — |',
    '| `docs/b.md` | B | b | — |',
    '<!-- map:end -->',
  ].join('\n')
  writeFileSync(join(docs, 'knowledge-map.md'), map)
  const chunks = [{ line: 1, text: 'текст', vec: 'x' }]
  writeFileSync(join(root, '.cache', 'memory-index.json'), JSON.stringify({
    version: 3,
    model: 'bge-m3',
    chunkChars: 1500,
    builtAt: new Date(Date.now() - 3600_000).toISOString(),
    files: {
      'docs/a.md': { sha: sha1(a), model: 'bge-m3', chunkChars: 1500, chunks },
      'docs/b.md': { sha: sha1(b), model: 'bge-m3', chunkChars: 1500, chunks },
      'docs/knowledge-map.md': { sha: sha1(map), model: 'bge-m3', chunkChars: 1500, chunks },
    },
  }))
  writeFileSync(join(docs, 'spiral', 'state.json'), JSON.stringify({
    memory: {
      latest: { questions: 12, hit1: 8, hit5: 12, mrr: 0.794, tokens_per_query: 2229, at: new Date().toISOString() },
      runs: [{ at: '2026-12-16T00:00:00.000Z', questions: 12, hit1: 8, hit5: 12, mrr: 0.794, tokens_per_query: 2229 }],
    },
    memory_expanded: {
      latest: { questions: 30, hit1: 13, hit5: 25, mrr: 0.607, tokens_per_query: 2413 },
    },
  }))
  writeFileSync(join(root, 'var', 'state', 'memory.json'), JSON.stringify({
    code: 0, durationSec: 12, finishedAt: new Date().toISOString(),
  }))
  const recall = join(root, 'corpus.tsv')
  writeFileSync(recall, [
    '2026-12-15\ts1\tQ\tвопрос про a',
    '2026-12-15\ts1\tA\tответ про a',
    '2026-12-16\ts2\tQ\tвопрос про b',
  ].join('\n'))
  return { root, recall }
}

test('memory snapshot reports three layers, health checks and rings', () => {
  const { root, recall } = fixture()
  const data = memorySnapshot(root, Date.now(), { recallPath: recall })
  assert.equal(data.ok, true)
  assert.deepEqual(data.types.map((type) => type.id), ['vector', 'map', 'recall'])
  assert.equal(data.health.level, 'ok')
  assert.equal(data.health.score, 100)
  assert.deepEqual(data.health.center, { label: 'здоровье', value: '100%' })
  assert.equal(data.health.rings.length, 3)
  const vector = data.types.find((type) => type.id === 'vector')
  assert.equal(vector.status, 'ok')
  assert.deepEqual(vector.center, { label: 'Hit@1', value: '8/12' })
  assert.ok(vector.stats.some((row) => row.label === 'Фрагментов' && row.value === '3'))
  assert.ok(vector.stats.some((row) => row.label === 'Дрейф' && row.value.startsWith('0 файлов')))
  assert.equal(vector.history.length, 1)
  assert.equal(vector.expanded.questions, 30)
  const map = data.types.find((type) => type.id === 'map')
  assert.equal(map.status, 'ok')
  assert.deepEqual(map.center, { label: 'покрытие', value: '2/2' })
  const memory = data.types.find((type) => type.id === 'recall')
  assert.equal(memory.status, 'ok')
  assert.ok(memory.stats.some((row) => row.label === 'Реплик' && row.value === '3'))
  assert.ok(memory.stats.some((row) => row.label === 'Сессий' && row.value === '2'))
  assert.ok(!JSON.stringify(data).includes('ответ про a'), 'corpus text must not leak into the snapshot')
})

test('missing files produce an empty but valid memory snapshot', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-memory-empty-'))
  const data = memorySnapshot(root, Date.now(), { recallPath: join(root, 'absent.tsv') })
  assert.equal(data.ok, true)
  assert.equal(data.health.level, 'bad')
  assert.equal(data.health.score, 0)
  for (const type of data.types) {
    assert.ok(Array.isArray(type.stats))
    assert.ok(Array.isArray(type.rings))
    assert.equal(type.status, 'missing')
  }
})

test('snapshot includes memory data without changing old fields', async () => {
  const { snapshot } = await import('../index.js')
  const { root, recall } = fixture()
  const data = snapshot(root, Date.now(), { memory: memorySnapshot(root, Date.now(), { recallPath: recall }) })
  assert.equal(data.version, '0.6.0')
  assert.equal(data.memory.ok, true)
  assert.equal(data.memory.types.length, 3)
})
