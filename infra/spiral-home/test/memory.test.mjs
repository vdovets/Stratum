import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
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
  const localDir = join(root, '.cache', 'memory')
  mkdirSync(localDir, { recursive: true })
  const db = new DatabaseSync(join(localDir, 'memory.sqlite'))
  db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  db.exec('CREATE TABLE files (path TEXT PRIMARY KEY, source TEXT NOT NULL, hash TEXT NOT NULL, mtime INTEGER NOT NULL, size INTEGER NOT NULL, chunks INTEGER NOT NULL)')
  db.exec("CREATE VIRTUAL TABLE memory_fts USING fts5(content, source UNINDEXED, path UNINDEXED, line UNINDEXED, ref UNINDEXED, tokenize = 'unicode61 remove_diacritics 2')")
  db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('builtAt', new Date(Date.now() - 3600_000).toISOString())
  db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('version', '1')
  const insFile = db.prepare('INSERT INTO files(path, source, hash, mtime, size, chunks) VALUES (?, ?, ?, ?, ?, ?)')
  const insChunk = db.prepare('INSERT INTO memory_fts(content, source, path, line, ref) VALUES (?, ?, ?, ?, ?)')
  for (const [rel, text] of [['docs/a.md', a], ['docs/b.md', b], ['docs/knowledge-map.md', map]]) {
    const abs = join(root, rel)
    const st = statSync(abs)
    insFile.run(rel, 'docs', sha1(text), Math.floor(st.mtimeMs), st.size, 1)
    insChunk.run('текст', 'docs', rel, 1, '')
  }
  db.close()
  return { root, recall }
}

test('memory snapshot reports four layers, health checks and rings', () => {
  const { root, recall } = fixture()
  const data = memorySnapshot(root, Date.now(), { recallPath: recall })
  assert.equal(data.ok, true)
  assert.deepEqual(data.types.map((type) => type.id), ['vector', 'map', 'recall', 'local', 'content-lang'])
  assert.equal(data.health.level, 'ok')
  assert.equal(data.health.score, 100)
  assert.deepEqual(data.health.center, { label: 'здоровье', value: '100%' })
  assert.equal(data.health.checks.length, 7)
  assert.equal(data.health.attention.length, 0)
  for (const check of data.health.checks) assert.ok(check.command, `check ${check.id} has a catch-up command`)
  assert.equal(data.health.rings.length, 3)
  const vector = data.types.find((type) => type.id === 'vector')
  assert.equal(vector.status, 'ok')
  assert.deepEqual(vector.center, { label: 'Hit@1', value: '8/12' })
  assert.ok(vector.stats.some((row) => row.label === 'Фрагментов' && row.value === '3'))
  assert.ok(vector.stats.some((row) => row.label === 'Дрейф' && row.value.startsWith('0 файлов')))
  assert.equal(vector.history.length, 1)
  assert.equal(vector.expanded.questions, 30)
  assert.equal(vector.trend.label, 'Hit@1 (smoke), %')
  assert.deepEqual(vector.trend.points, [67])
  assert.ok(vector.tables.some((row) => row.label === 'Замок сборки'))
  assert.ok(vector.tables.some((row) => row.label === 'Целостность JSON'))
  assert.ok(vector.telemetry.some((row) => row.label === 'ETA (оценка)'))
  assert.ok(Array.isArray(vector.staleFiles))
  const map = data.types.find((type) => type.id === 'map')
  assert.equal(map.status, 'ok')
  assert.deepEqual(map.center, { label: 'покрытие', value: '2/2' })
  assert.ok(map.tables.some((row) => row.label === 'Целостность'))
  assert.ok(map.telemetry.some((row) => row.label === 'Догон'))
  assert.ok(Array.isArray(map.staleFiles))
  const memory = data.types.find((type) => type.id === 'recall')
  assert.equal(memory.status, 'ok')
  assert.ok(memory.stats.some((row) => row.label === 'Реплик' && row.value === '3'))
  assert.ok(memory.stats.some((row) => row.label === 'Сессий' && row.value === '2'))
  assert.ok(memory.tables.some((row) => row.label === 'Хранилище'))
  assert.ok(memory.telemetry.some((row) => row.label === 'Сборка'))
  const local = data.types.find((type) => type.id === 'local')
  assert.equal(local.status, 'ok')
  assert.deepEqual(local.center, { label: 'фрагментов', value: '3' })
  assert.ok(local.stats.some((row) => row.label === 'Документов' && row.value === '3'))
  assert.ok(local.stats.some((row) => row.label === 'Дрейф' && row.value.startsWith('0 файлов')))
  assert.ok(local.tables.some((row) => row.label === 'Целостность (quick_check)' && row.value === 'ok'))
  assert.ok(local.tables.some((row) => row.label === 'Сироты / дубли' && row.value === '0 / 0'))
  assert.ok(local.tables.some((row) => row.label === 'VACUUM / optimize'))
  assert.ok(local.telemetry.some((row) => row.label === 'Доступ'))
  assert.ok(local.counts.schemaOk === undefined)
  assert.ok(!JSON.stringify(data).includes('ответ про a'), 'corpus text must not leak into the snapshot')
})

test('missing files produce an empty but valid memory snapshot', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-memory-empty-'))
  const data = memorySnapshot(root, Date.now(), { recallPath: join(root, 'absent.tsv') })
  assert.equal(data.ok, true)
  assert.equal(data.health.level, 'bad')
  assert.equal(data.health.score, 0)
  assert.deepEqual(data.types.map((type) => type.id), ['vector', 'map', 'recall', 'local', 'content-lang'])
  assert.equal(data.health.attention.length, 7)
  for (const item of data.health.attention) assert.ok(item.command, `attention ${item.id} has a command`)
  for (const type of data.types.filter((t) => t.id !== 'content-lang')) {
    assert.ok(Array.isArray(type.stats))
    assert.ok(Array.isArray(type.rings))
    assert.equal(type.status, 'missing')
  }
})

test('snapshot includes memory data without changing old fields', async () => {
  const { snapshot } = await import('../index.js')
  const { root, recall } = fixture()
  const data = snapshot(root, Date.now(), { memory: memorySnapshot(root, Date.now(), { recallPath: recall }) })
  assert.equal(data.version, '0.20.0')
  assert.equal(data.memory.ok, true)
  assert.equal(data.memory.types.length, 5)
})

test('memory snapshot attaches history trends for all layers', () => {
  const { root, recall } = fixture()
  writeFileSync(join(root, 'var', 'state', 'memory-health.json'), JSON.stringify({
    version: 1,
    runs: [
      { at: '2026-12-17T09:00:00.000Z', score: 43, level: 'warn', types: { vector: { share: 0.5 }, map: { share: 0.5 }, recall: { share: 0 }, local: { share: 0.7 } } },
      { at: '2026-12-17T10:00:00.000Z', score: 100, level: 'ok', types: { vector: { share: 1 }, map: { share: 1 }, recall: { share: 1 }, local: { share: 1 } } },
    ],
  }))
  const data = memorySnapshot(root, Date.now(), { recallPath: recall })
  for (const type of data.types.filter((t) => t.id !== 'content-lang')) {
    assert.equal(type.trend.label, 'здоровье слоя, %')
    assert.equal(type.trend.points.length, 2)
  }
  assert.deepEqual(data.types.find((type) => type.id === 'vector').trend.points, [50, 100])
})

test('recall по умолчанию — постоянный .cache/recall, не /tmp', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-recall-default-'))
  mkdirSync(join(root, '.cache', 'recall'), { recursive: true })
  writeFileSync(join(root, '.cache', 'recall', 'corpus.tsv'), [
    '2026-12-12\tsess-1\tQ\tвопрос про restic',
    '2026-12-12\tsess-1\tA\tответ про restic',
  ].join('\n'))
  const data = memorySnapshot(root, Date.now())
  const recall = data.types.find((type) => type.id === 'recall')
  assert.notEqual(recall.status, 'missing')
  assert.ok(recall.tables.some((row) => row.label === 'Хранилище' && row.value === 'постоянный путь'))
  assert.ok(recall.notes.some((note) => note.includes('.cache/recall/corpus.tsv')), 'notes name the persistent file')
})

test('memory snapshot: экран переводов — строки source→translation со статусом', () => {
  const { root, recall } = fixture()
  const sourceText = 'привет мир'
  const englishText = 'hello world'
  writeFileSync(join(root, 'docs', 'ru.md'), sourceText)
  writeFileSync(join(root, 'docs', 'ru.en.md'), englishText)
  writeFileSync(join(root, '.cache', 'content-translations.json'), JSON.stringify({
    version: 1,
    items: {
      'docs/ru.md': {
        source: 'docs/ru.md',
        translation: 'docs/ru.en.md',
        lang: 'en',
        sourceSha1: sha1(sourceText),
        translationSha1: sha1(englishText),
        markedAt: '2026-12-23T00:00:00.000Z',
      },
    },
  }))
  const content = memorySnapshot(root, Date.now(), { recallPath: recall }).types.find((type) => type.id === 'content-lang')
  assert.equal(content.translations.length, 1)
  const row = content.translations[0]
  assert.equal(row.source, 'docs/ru.md')
  assert.equal(row.translation, 'docs/ru.en.md')
  assert.equal(row.lang, 'en')
  assert.equal(row.status, 'ok')
  assert.ok(!JSON.stringify(content).includes(sourceText), 'текст перевода в снимок не попадает')
  writeFileSync(join(root, 'docs', 'ru.md'), sourceText + '!')
  const stale = memorySnapshot(root, Date.now(), { recallPath: recall }).types.find((type) => type.id === 'content-lang').translations[0]
  assert.equal(stale.status, 'stale')
  assert.deepEqual(stale.reasons, ['source'])
})
