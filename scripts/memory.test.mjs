import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  build,
  DEFAULT_RECALL,
  maintenance,
  buildFtsQuery,
  chunkMarkdown,
  search,
  stemWord,
} from './memory.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'memory.mjs')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'memory-test-'))
  mkdirSync(join(root, 'docs', 'decisions'), { recursive: true })
  mkdirSync(join(root, 'docs', 'sessions'), { recursive: true })
  mkdirSync(join(root, 'inbox'), { recursive: true })
  return {
    root,
    indexPath: join(root, '.cache', 'memory', 'memory.sqlite'),
    recallPath: join(root, 'no-recall.tsv'),
    write(rel, text) {
      const abs = join(root, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, text)
    },
  }
}

test('stemWord: русские окончания и английское множественное число', () => {
  assert.equal(stemWord('бэкапы'), 'бэкап')
  assert.equal(stemWord('бэкапов'), 'бэкап')
  assert.equal(stemWord('plane'), 'plane')
  assert.equal(stemWord('plugins'), 'plugin')
  assert.equal(stemWord('0018'), '0018')
  assert.equal(stemWord('восстановление'), 'восстановлен')
})

test('buildFtsQuery: стоп-слова вне запроса, основы через OR', () => {
  const q = buildFtsQuery('Как устроены стражи')
  assert.equal(q, '"страж"', 'общий глагол вопроса не тянет ложные попадания')
  assert.ok(!q.includes('"как"'))
  const tokens = buildFtsQuery('Что решили про токены')
  assert.match(tokens, /"токен"/)
  assert.ok(!tokens.includes('"решил"'))
  assert.match(buildFtsQuery('почему выбрали Plane'), /"plane"/)
  assert.equal(buildFtsQuery('и это на в'), '')
})

test('chunkMarkdown: пустой текст — нет фрагментов, строки — с 1', () => {
  assert.deepEqual(chunkMarkdown('   \n\n'), [])
  const chunks = chunkMarkdown('один\nдва\n\nчетыре', 10)
  assert.ok(chunks.length >= 2)
  assert.equal(chunks[0].line, 1)
  assert.ok(chunks.some((c) => c.line >= 2))
})

test('поиск: ранжирование BM25 ставит документ с обоими словами выше', () => {
  const f = fixture()
  f.write('docs/alpha.md', '# Профиль restic\n\nБэкапы restic идут в /opt/backups/restic каждый день.\nБэкапы restic проверяются скриптом.\n')
  f.write('docs/beta.md', '# Разное\n\nздесь просто упомянут restic один раз.\n')
  f.write('docs/empty.md', '')
  const r = search({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath, query: 'куда идут бэкапы restic', limit: 3 })
  assert.equal(r.outcome, 'found')
  assert.equal(r.fragments[0].path, 'docs/alpha.md')
  assert.equal(r.snapshot.model, 'fts5-bm25')
  assert.equal(typeof r.fragments[0].score, 'number')
  assert.match(r.fragments[0].text, /restic/)
  assert.equal(r.fragments.every((x) => typeof x.line === 'number' && x.line >= 1), true)
})

test('карта знаний: строка карты отвечает целевым документом', () => {
  const f = fixture()
  f.write('docs/target.md', '# Целевой документ\n\nтут сухой остаток без слова-подсказки\n')
  f.write('docs/other.md', '# Другое\n\nсовсем про иное\n')
  f.write(
    'docs/knowledge-map.md',
    '# Карта знаний\n\n| Документ | О чём | Ключевые слова | Разделы |\n|---|---|---|---|\n| `docs/target.md` | Как устроены волшебные стражи проекта | страж, волшебство | Зачем |\n',
  )
  const r = search({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath, query: 'как устроены волшебные стражи', limit: 3 })
  assert.equal(r.fragments[0].path, 'docs/target.md')
  assert.equal(r.fragments[0].source, 'map')
})

test('секреты маскируются при индексации и не находятся по значению', () => {
  const f = fixture()
  f.write('docs/secret.md', '# Настройка\n\npassword: hunter2secret\napi_key=abc12345\nдлинное значение AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\n')
  const stats = build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  assert.ok(stats.totalChunks >= 1)
  const byValue = search({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath, query: 'hunter2secret', limit: 3 })
  assert.equal(byValue.outcome, 'no_results')
  const byWord = search({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath, query: 'настройка password', limit: 3 })
  assert.equal(byWord.outcome, 'found')
  assert.ok(!/hunter2secret|abc12345|AAAAA{10}/.test(byWord.fragments[0].text), 'сырой секрет в выдаче')
  assert.match(byWord.fragments[0].text, /скрыто/)
})

test('пустой корпус: сборка проходит, поиск даёт no_results', () => {
  const root = mkdtempSync(join(tmpdir(), 'memory-empty-'))
  const indexPath = join(root, '.cache', 'memory', 'memory.sqlite')
  const stats = build({ root, indexPath, recallPath: join(root, 'none.tsv') })
  assert.equal(stats.totalChunks, 0)
  const r = search({ root, indexPath, recallPath: join(root, 'none.tsv'), query: 'что-нибудь', limit: 3 })
  assert.equal(r.outcome, 'no_results')
  assert.deepEqual(r.fragments, [])
})

test('инкрементальная сборка: второй прогон — без изменений, правка — один файл', () => {
  const f = fixture()
  f.write('docs/a.md', '# A\n\nпервый документ про альфа\n')
  f.write('docs/b.md', '# B\n\nвторой документ про бета\n')
  const first = build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  assert.equal(first.indexed, 2)
  const second = build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  assert.equal(second.indexed, 0)
  assert.equal(second.skipped, 2)
  f.write('docs/b.md', '# B\n\nвторой документ про гамма\n')
  const third = build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  assert.equal(third.indexed, 1)
  assert.equal(third.skipped, 1)
  const gamma = search({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath, query: 'гамма', limit: 3 })
  assert.equal(gamma.fragments[0].path, 'docs/b.md')
  rmSync(join(f.root, 'docs', 'a.md'))
  const fourth = build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  assert.equal(fourth.removed, 1)
  assert.equal(statSync(f.indexPath).mode & 0o777, 0o600)
})

test('recall: строки выжимки ищутся как recall:<session> и тоже маскируются', () => {
  const f = fixture()
  const recall = join(f.root, 'corpus.tsv')
  writeFileSync(recall, '2026-12-12\tsess-1\tA\tОбсудили куда идут бэкапы restic и token=секрет12345\n')
  build({ root: f.root, indexPath: f.indexPath, recallPath: recall })
  const r = search({ root: f.root, indexPath: f.indexPath, recallPath: recall, query: 'бэкапы restic', limit: 3 })
  assert.equal(r.outcome, 'found')
  assert.equal(r.fragments[0].path, 'recall:sess-1')
  assert.equal(r.fragments[0].source, 'recall')
  assert.ok(!r.fragments[0].text.includes('секрет12345'))
})

test('CLI: --json-контракт, no_results — код 0, пустой запрос — код 2', () => {
  const f = fixture()
  f.write('docs/one.md', '# Один\n\nтекст про маяк\n')
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, '--root', f.root, '--index', f.indexPath, '--recall', f.recallPath, ...args], { encoding: 'utf8' })
  const found = run('--json', 'маяк')
  assert.equal(found.status, 0, found.stderr)
  const parsed = JSON.parse(found.stdout)
  assert.equal(parsed.outcome, 'found')
  assert.equal(parsed.fragments[0].path, 'docs/one.md')
  assert.ok(parsed.snapshot.builtAt)
  assert.equal(parsed.snapshot.version, 1)

  const miss = run('--json', 'нетакогословавкорпусе')
  assert.equal(miss.status, 0, miss.stderr)
  assert.equal(JSON.parse(miss.stdout).outcome, 'no_results')

  const bad = run('--query', '')
  assert.equal(bad.status, 2)
  assert.equal(run().status, 2)
})

test('recall по умолчанию — постоянный путь в .cache, не /tmp', () => {
  assert.match(DEFAULT_RECALL, /\.cache[\/\\]recall[\/\\]corpus\.tsv$/)
  assert.ok(!DEFAULT_RECALL.startsWith('/tmp/'))
})

test('--maintenance: integrity_check ok, optimize и VACUUM выполнены', () => {
  const f = fixture()
  f.write('docs/a.md', '# A\n\nтекст про маяк и память\n')
  build({ root: f.root, indexPath: f.indexPath, recallPath: f.recallPath })
  const res = maintenance({ root: f.root, indexPath: f.indexPath })
  assert.equal(res.ok, true)
  assert.equal(res.integrity, 'ok')
  assert.equal(res.optimized, true)
  assert.equal(res.vacuumed, true)
  assert.ok(res.sizeBytes > 0)
  const run = spawnSync(process.execPath, [SCRIPT, '--root', f.root, '--index', f.indexPath, '--maintenance', '--json'], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(JSON.parse(run.stdout).ok, true)
})
