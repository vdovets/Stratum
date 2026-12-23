#!/usr/bin/env node
/**
 * @file scripts/memory-search.test.mjs
 * @role Тесты memory-search без сети и без Ollama: нарезка, векторы, инкрементальная
 *       сборка и поиск проверяются на подменённом эмбеддере.
 *
 *   node --test scripts/memory-search.test.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  buildIndex,
  collectFiles,
  chunkText,
  cosine,
  decodeVector,
  encodeVector,
  estimateTokens,
  loadIndex,
  readIndex,
  scanFreshness,
  pathWeight,
  tokenize,
  stemRu,
  parseArgs,
  saveIndex,
  searchIndex,
  topK,
  CHUNK_CHARS,
  HISTORY_WEIGHT,
  EXIT_STALE,
  MODEL,
} from './memory-search.mjs'

/** Детерминированный «эмбеддер»: три темы вместо 1024 измерений. */
function fakeEmbed(calls = { count: 0 }) {
  const fn = async (texts) => {
    calls.count += texts.length
    return texts.map((text) => {
      if (/alpha/.test(text)) return [1, 0, 0]
      if (/beta/.test(text)) return [0, 1, 0]
      return [0, 0, 1]
    })
  }
  fn.calls = calls
  return fn
}

function tempRepo(files) {
  const repo = mkdtempSync(join(tmpdir(), 'memory-search-'))
  for (const [rel, text] of Object.entries(files)) {
    const full = join(repo, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, text)
  }
  return repo
}

test('фрагменты: шапка карточки пропускается, строка начала верная', () => {
  const text = ['---', 'topic: Бэкапы', '---', '# Про бэкапы', '', 'Внешние копии уходят на Диск частями.', '', '## Схема', 'таймер 03:30'].join('\n')
  const chunks = chunkText(text, { maxChars: 10000, minChars: 10 })
  assert.equal(chunks.length, 1)
  assert.equal(chunks[0].line, 4, 'первая строка после шапки — четвёртая')
  assert.ok(chunks[0].text.includes('Внешние копии'), chunks[0].text)
  assert.ok(!chunks[0].text.includes('topic: Бэкапы'), 'шапка в фрагмент не идёт')
})

test('фрагменты: длинный текст режется и каждая часть помнит строку', () => {
  const paragraph = 'Слово '.repeat(120)
  const text = Array.from({ length: 8 }, (_, i) => `## Раздел ${i}\n\n${paragraph}`).join('\n\n')
  const chunks = chunkText(text, { maxChars: 1500, minChars: 50 })
  assert.ok(chunks.length >= 3, 'документ должен разрезаться')
  let previous = 0
  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 1500 + 800, String(chunk.text.length))
    assert.ok(chunk.line >= 1 && chunk.line > previous - 1)
    previous = chunk.line
  }
  assert.deepEqual(chunkText('   ', {}), [])
})

test('вектор переживает base64-кодирование', () => {
  const values = Array.from({ length: 1024 }, (_, i) => i / 3)
  const decoded = decodeVector(encodeVector(values))
  assert.equal(decoded.length, values.length)
  assert.ok(Math.abs(decoded[10] - values[10]) < 1e-6)
})

test('косинус и топ-k', () => {
  assert.ok(Math.abs(cosine([1, 0, 0], [1, 0, 0]) - 1) < 1e-6)
  assert.ok(Math.abs(cosine([1, 0, 0], [0, 1, 0])) < 1e-6)
  const top = topK(
    [
      { name: 'c', score: 0.1 },
      { name: 'a', score: 0.9 },
      { name: 'b', score: 0.5 },
    ],
    2,
  )
  assert.deepEqual(top.map((x) => x.name), ['a', 'b'])
})

test('инкрементальная сборка: без изменений эмбеддер не зовётся', async () => {
  const repo = tempRepo({
    'docs/a.md': '# Alpha\n\n' + 'alpha '.repeat(300),
    'docs/sessions/card.md': '# Beta\n\n' + 'beta '.repeat(300),
  })
  try {
    const calls = { count: 0 }
    const embed = fakeEmbed(calls)
    const first = await buildIndex({ repo, embed, indexPath: '.cache/index.json' })
    saveIndex(first.index, repo, '.cache/index.json')
    const chunksFirst = Object.values(first.index.files).reduce((s, f) => s + f.chunks.length, 0)
    assert.ok(chunksFirst >= 2)
    assert.ok(calls.count >= 2)

    const before = calls.count
    const second = await buildIndex({ repo, embed, indexPath: '.cache/index.json' })
    assert.equal(second.reused, 2, 'оба файла должны переиспользоваться')
    assert.equal(calls.count, before, 'эмбеддер не должен вызываться повторно')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('изменённый файл пересчитывается, остальные переиспользуются', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(200), 'docs/b.md': 'beta '.repeat(200) })
  try {
    const calls = { count: 0 }
    const embed = fakeEmbed(calls)
    const first = await buildIndex({ repo, embed, indexPath: 'index.json' })
    saveIndex(first.index, repo, 'index.json')
    const before = calls.count
    writeFileSync(join(repo, 'docs/a.md'), 'alpha изменённый '.repeat(200))
    const again = await buildIndex({ repo, embed, indexPath: 'index.json' })
    assert.equal(again.reused, 1)
    assert.ok(calls.count > before)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('поиск возвращает документ, а не случайный фрагмент', async () => {
  const repo = tempRepo({
    'docs/alpha.md': '# Alpha\n\n' + 'alpha внешние копии бэкапа '.repeat(80),
    'docs/beta.md': '# Beta\n\n' + 'beta про задачи и планер '.repeat(80),
  })
  try {
    const embed = fakeEmbed()
    const { index } = await buildIndex({ repo, embed, indexPath: 'index.json' })
    const results = await searchIndex('alpha', { index, top: 2, embed })
    assert.equal(results[0].path, 'docs/alpha.md')
    assert.ok(results[0].score > 0.99)
    assert.ok(results[0].text.includes('alpha'))
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('индекс читается с диска и не принимает чужую модель', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(200) })
  try {
    const { index } = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    const file = saveIndex(index, repo, 'state/index.json')
    const loaded = loadIndex(repo, 'state/index.json')
    assert.deepEqual(Object.keys(loaded.files), ['docs/a.md'])
    assert.ok(Math.abs(decodeVector(loaded.files['docs/a.md'].chunks[0].vec)[0] - 1) < 1e-6)
    assert.ok(file.startsWith(repo))
    const foreign = { ...loaded, model: 'nomic-embed-text' }
    writeFileSync(join(repo, 'state/index.json'), JSON.stringify(foreign))
    assert.equal(loadIndex(repo, 'state/index.json'), null, 'чужая модель — индекс не наш')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('оценка токенов по символам согласована с 0020', () => {
  assert.equal(estimateTokens(2500), 1000)
  assert.equal(estimateTokens(0), 0)
})

test('сборка не трогает живой индекс: чекпоинт в *.partial, подмена в конце', async () => {
  const files = {}
  for (let i = 0; i < 21; i++) files[`docs/f${i}.md`] = `alpha ${i} `.repeat(40)
  const repo = tempRepo(files)
  try {
    await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    const seen = []
    const inspecting = async (texts) => {
      seen.push({
        partial: existsSync(join(repo, 'state/index.json.partial')),
        live: Object.keys(JSON.parse(readFileSync(join(repo, 'state/index.json'), 'utf8')).files).length,
      })
      return texts.map(() => [1, 0, 0])
    }
    // 21 новых файла: чекпоинт успевает сработать, пока идут вставки.
    for (let i = 21; i < 42; i++) writeFileSync(join(repo, `docs/f${i}.md`), `beta ${i} `.repeat(40))
    await buildIndex({ repo, embed: inspecting, indexPath: 'state/index.json' })
    assert.equal(seen.length, 21)
    assert.ok(seen.every((s) => s.live === 21), 'живой индекс не менялся во время сборки')
    assert.ok(seen.some((s) => s.partial), 'чекпоинт писался в partial')
    const liveAfter = JSON.parse(readFileSync(join(repo, 'state/index.json'), 'utf8'))
    assert.equal(Object.keys(liveAfter.files).length, 42)
    assert.equal(existsSync(join(repo, 'state/index.json.partial')), false, 'partial убран после подмены')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('partial не съедает переиспользование живого индекса', async () => {
  const files = {}
  for (let i = 0; i < 21; i++) files[`docs/f${i}.md`] = `alpha ${i} `.repeat(40)
  const repo = tempRepo(files)
  try {
    await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    // Обрыв: partial из 20 файлов при живом индексе из 21.
    const live = JSON.parse(readFileSync(join(repo, 'state/index.json'), 'utf8'))
    delete live.files['docs/f20.md']
    writeFileSync(join(repo, 'state/index.json.partial'), JSON.stringify(live))
    let counted = 0
    const done = await buildIndex({ repo, embed: async (t) => { counted += t.length; return t.map(() => [1, 0, 0]) }, indexPath: 'state/index.json' })
    assert.equal(counted, 0, 'все 21 файл переиспользованы: partial не вытеснил живой индекс')
    assert.equal(done.reused, 21)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('оборванная сборка оставляет *.partial и продолжается с него', async () => {
  const files = {}
  for (let i = 0; i < 21; i++) files[`docs/f${i}.md`] = `alpha ${i} `.repeat(40)
  const repo = tempRepo(files)
  try {
    let calls = 0
    const failing = async (texts) => {
      calls += texts.length
      if (calls > 20) throw new Error('обрыв')
      return texts.map(() => [1, 0, 0])
    }
    await assert.rejects(() => buildIndex({ repo, embed: failing, indexPath: 'state/index.json' }))
    assert.equal(existsSync(join(repo, 'state/index.json.partial')), true, 'чекпоинт сохранён в partial')
    assert.equal(existsSync(join(repo, 'state/index.json')), false, 'живой индекс не создан')

    const reuse = { count: 0 }
    const embed2 = async (texts) => { reuse.count += texts.length; return texts.map(() => [1, 0, 0]) }
    const done = await buildIndex({ repo, embed: embed2, indexPath: 'state/index.json' })
    assert.equal(reuse.count, 1, 'переиспользовано 20 файлов, досчитан один')
    const live = JSON.parse(readFileSync(join(repo, 'state/index.json'), 'utf8'))
    assert.equal(Object.keys(live.files).length, 21)
    assert.equal(existsSync(join(repo, 'state/index.json.partial')), false)
    assert.equal(done.reused, 20)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('замок сборки: живой pid — отказ, мёртвый — снимается', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(40) })
  try {
    const lock = join(repo, 'state/index.json.lock')
    mkdirSync(join(repo, 'state'), { recursive: true })
    writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
    await assert.rejects(
      () => buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' }),
      /уже идёт сборка индекса/,
      'второй запуск при живом писателе должен отказать',
    )
    // Живой pid, но замок старше TTL — тоже снимается (pid переиспользуется).
    writeFileSync(lock, JSON.stringify({ pid: process.pid, at: '2026-12-13T00:00:00Z' }))
    const taken = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    assert.equal(taken.files, 1, 'просроченный замок снимается')

    // Мёртвый замок (процесса 999999 нет) — снимается, сборка идёт.
    writeFileSync(lock, JSON.stringify({ pid: 999999, at: new Date().toISOString() }))
    const done = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    assert.equal(done.files, 1)
    assert.equal(existsSync(lock), false, 'замок снят после сборки')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})


test('свежесть: видит нет/устарел/лишний и считает расхождения', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(40), 'docs/b.md': 'beta '.repeat(40) })
  try {
    const { index } = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'index.json' })
    const clean = scanFreshness({ repo, indexPath: 'index.json', index })
    assert.equal(clean.drift, 0)
    writeFileSync(join(repo, 'docs/a.md'), 'alpha изменён '.repeat(40))
    writeFileSync(join(repo, 'docs/c.md'), 'gamma '.repeat(40))
    const scan = scanFreshness({ repo, indexPath: 'index.json', index: JSON.parse(JSON.stringify(index)) })
    assert.deepEqual(scan.stale, ['docs/a.md'])
    assert.deepEqual(scan.missing, ['docs/c.md'])
    assert.equal(scan.drift, 2)
    assert.deepEqual(scan.extra, [])
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('readIndex называет причину: нет файла, битый JSON, чужая модель, чужой chunkChars', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(40) })
  try {
    assert.deepEqual(readIndex(repo, 'missing.json'), { index: null, reason: 'missing' })
    const { index } = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'state/index.json' })
    saveIndex(index, repo, 'state/index.json')
    const file = join(repo, 'state/index.json')
    const original = readFileSync(file, 'utf8')
    writeFileSync(file, '{ broken')
    assert.match(readIndex(repo, 'state/index.json').reason, /^parse:/)
    writeFileSync(file, JSON.stringify({ ...JSON.parse(original), model: 'nomic-embed-text' }))
    assert.match(readIndex(repo, 'state/index.json').reason, /модель/)
    writeFileSync(file, JSON.stringify({ ...JSON.parse(original), chunkChars: 999 }))
    assert.match(readIndex(repo, 'state/index.json').reason, /chunkChars/)
    const withFileStamp = JSON.parse(original)
    withFileStamp.files['docs/a.md'].chunkChars = 999
    writeFileSync(file, JSON.stringify(withFileStamp))
    assert.match(readIndex(repo, 'state/index.json').reason, /docs\/a\.md.*chunkChars/)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('чужой chunkChars не переиспользует старые векторы, а пересобирает файл', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(80) })
  try {
    let calls = 0
    const embed = async (texts) => { calls += texts.length; return texts.map(() => [1, 0, 0]) }
    const first = await buildIndex({ repo, embed, indexPath: 'index.json' })
    saveIndex(first.index, repo, 'index.json')
    const before = calls
    const data = JSON.parse(readFileSync(join(repo, 'index.json'), 'utf8'))
    data.chunkChars = 999
    writeFileSync(join(repo, 'index.json'), JSON.stringify(data))
    assert.equal(loadIndex(repo, 'index.json'), null)
    const again = await buildIndex({ repo, embed, indexPath: 'index.json' })
    assert.ok(calls > before, 'файл пересчитан, а не смешан со старыми векторами')
    assert.equal(again.reused, 0)
    const saved = loadIndex(repo, 'index.json')
    assert.equal(saved.chunkChars, CHUNK_CHARS)
    assert.equal(saved.files['docs/a.md'].model, MODEL)
    assert.equal(saved.files['docs/a.md'].chunkChars, CHUNK_CHARS)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('канонический docs/ важнее history/archive при одинаковом тексте', async () => {
  const repo = tempRepo({
    'docs/canonical.md': 'alpha '.repeat(80),
    'docs/history/copy.md': 'alpha '.repeat(80),
    'docs/archive/old.md': 'alpha '.repeat(80),
  })
  try {
    const { index } = await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'index.json' })
    assert.equal(pathWeight('docs/x.md'), 1)
    assert.equal(pathWeight('docs/history/x.md'), HISTORY_WEIGHT)
    assert.equal(pathWeight('docs/archive/x.md'), HISTORY_WEIGHT)
    const results = await searchIndex('alpha', { index, top: 3, embed: fakeEmbed() })
    assert.equal(results[0].path, 'docs/canonical.md')
    assert.ok(results[0].score > results[1].score)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('--query при отставшем индексе печатает предупреждение и код 4, --allow-stale снимает код', async () => {
  const repo = tempRepo({ 'docs/a.md': 'alpha '.repeat(40) })
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const input = JSON.parse(body).input
      const count = Array.isArray(input) ? input.length : 1
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ embeddings: Array.from({ length: count }, () => Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0))) }))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const run = (extra = []) => new Promise((resolve) => {
    const child = spawn(process.execPath, [
      new URL('./memory-search.mjs', import.meta.url).pathname,
      '--query', 'alpha', '--json', '--repo', repo, '--index', 'index.json', ...extra,
    ], { env: { ...process.env, OLLAMA_URL: `http://127.0.0.1:${port}` } })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (data) => { stdout += data })
    child.stderr.on('data', (data) => { stderr += data })
    child.on('close', (code) => resolve({ code, stdout, stderr }))
  })
  try {
    await buildIndex({ repo, embed: fakeEmbed(), indexPath: 'index.json' })
    writeFileSync(join(repo, 'docs/b.md'), 'beta '.repeat(40))
    const stale = await run()
    assert.equal(stale.code, EXIT_STALE)
    assert.match(stale.stderr, /индекс отстал/)
    const body = JSON.parse(stale.stdout)
    assert.ok(body.stale.drift >= 1)
    assert.equal(body.results[0].path, 'docs/a.md')
    const allowed = await run(['--allow-stale'])
    assert.equal(allowed.code, 0)
    assert.match(allowed.stderr, /индекс отстал/)
    assert.equal(parseArgs(['--query', 'x', '--allow-stale']).allowStale, true)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    rmSync(repo, { recursive: true, force: true })
  }
})

test('лёгкое преимущество history не перебивает канонический docs/', async () => {
  const index = {
    version: 3,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    files: {
      'docs/canonical.md': { sha: 'x', chunks: [{ line: 1, text: 'alpha', vec: encodeVector([0.97, 0.24]) }] },
      'docs/history/copy.md': { sha: 'y', chunks: [{ line: 1, text: 'alpha', vec: encodeVector([1, 0]) }] },
    },
  }
  const embed = async () => [[1, 0]]
  const results = await searchIndex('alpha', { index, top: 2, embed })
  assert.equal(results[0].path, 'docs/canonical.md', 'вес 0.95 перекрывает небольшое преимущество history')
})

test('покрытие: docs, AGENTS.md, infra и projects/*/docs', () => {
  const repo = tempRepo({
    'docs/a.md': 'alpha',
    'AGENTS.md': 'agent rules',
    'infra/x.md': 'infra doc',
    'infra/sub/y.md': 'nested infra',
    'projects/p1/docs/z.md': 'project doc',
    'projects/p1/README.md': 'не docs проекта',
    'projects/p1/src/code.md': 'не docs проекта',
    'projects/p2/docs/nested/n.md': 'вложенный docs проекта',
  })
  try {
    const files = collectFiles(repo)
    for (const want of ['docs/a.md', 'AGENTS.md', 'infra/x.md', 'infra/sub/y.md', 'projects/p1/docs/z.md', 'projects/p2/docs/nested/n.md']) {
      assert.ok(files.includes(want), 'должен быть в индексе: ' + want)
    }
    assert.ok(!files.includes('projects/p1/README.md'))
    assert.ok(!files.includes('projects/p1/src/code.md'))
    assert.equal(new Set(files).size, files.length, 'без дублей')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('кэш чанка: правка одного абзаца не пересчитывает неизменённый', async () => {
  const a = 'alpha '.repeat(220)
  const b = 'beta '.repeat(220)
  const original = '# Doc\n\n' + a + '\n\n' + b + '\n'
  assert.equal(chunkText(original).length, 2, 'ожидаем два фрагмента')
  const repo = tempRepo({ 'docs/a.md': original })
  try {
    const calls = { count: 0 }
    const embed = fakeEmbed(calls)
    const first = await buildIndex({ repo, embed, indexPath: 'index.json' })
    assert.equal(first.embedded, 2)
    const before = calls.count
    writeFileSync(join(repo, 'docs/a.md'), '# Doc\n\n' + 'gamma '.repeat(220) + '\n\n' + b + '\n')
    const again = await buildIndex({ repo, embed, indexPath: 'index.json' })
    assert.equal(again.reused, 0, 'файл изменился — пересобирается')
    assert.equal(again.embedded, 1, 'в эмбеддер ушёл только изменённый фрагмент')
    assert.equal(again.reusedChunks, 1, 'неизменённый фрагмент переиспользовал вектор')
    assert.equal(calls.count - before, 1)
    const saved = loadIndex(repo, 'index.json')
    const chunks = saved.files['docs/a.md'].chunks
    assert.equal(chunks.length, 2)
    assert.ok(chunks[0].h && chunks[1].h, 'у фрагментов есть sha1 текста')
    assert.deepEqual(Array.from(decodeVector(chunks[1].vec)), [0, 1, 0], 'старый вектор сохранён')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('стеммер: параллельные/параллельных и сессии/сессий — одна основа', () => {
  assert.equal(stemRu('параллельные'), stemRu('параллельных'))
  assert.equal(stemRu('сессии'), stemRu('сессий'))
  assert.ok(tokenize('как синхронизируются параллельные сессии').includes(stemRu('параллельные')))
  assert.ok(!tokenize('как синхронизируются').includes('как'), 'стоп-слово выкинуто')
  assert.ok(tokenize('数学和算法').includes('数学'), 'CJK режется на биграммы')
  assert.ok(!tokenize('数学和算法').includes('数学和算法'), 'CJK-строка не одним токеном')
  assert.ok(tokenize('алгоритм 算法').includes('算法'))
  assert.ok(tokenize('数据检索').includes('数据'), 'словарная сегментация: 数据')
  assert.ok(tokenize('数据检索').includes('检索'), 'словарная сегментация: 检索')
  assert.ok(!tokenize('数据检索').includes('数据检索'), 'словарный термин не склеивает строку целиком')
  assert.ok(tokenize('未知词组').includes('知词'), 'вне словаря — биграммы')
  assert.ok(tokenize('café').includes('cafe'), 'латинская диакритика снимается')
  assert.ok(tokenize('cafe').includes('cafe'))
})

test('гибрид: BM25 поднимает точный термин, когда косинус чуть сильнее у другого', async () => {
  const index = {
    version: 3,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    files: {
      'docs/lexical.md': { sha: 'a', chunks: [{ line: 1, text: 'alpha уникальный термин параллельные сессии', vec: encodeVector([0.9, 0.43589]) }] },
      'docs/semantic.md': { sha: 'b', chunks: [{ line: 1, text: 'beta другое', vec: encodeVector([1, 0]) }] },
    },
  }
  const embed = async () => [[1, 0]]
  const results = await searchIndex('уникальный термин параллельные сессии', { index, top: 2, embed })
  assert.equal(results[0].path, 'docs/lexical.md')
  assert.ok(results[0].bm25 > 0)
})

test('гибрид считает лексику документа по двум лучшим фрагментам', async () => {
  const index = {
    version: 3,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    files: {
      'docs/one-chunk.md': { sha: 'a', chunks: [{ line: 1, text: 'alpha', vec: encodeVector([1, 0]) }] },
      'docs/two-chunks.md': { sha: 'b', chunks: [
        { line: 1, text: 'alpha alpha', vec: encodeVector([1, 0]) },
        { line: 2, text: 'alpha alpha', vec: encodeVector([1, 0]) },
      ] },
    },
  }
  const embed = async () => [[1, 0]]
  const results = await searchIndex('alpha alpha', { index, top: 2, embed })
  assert.equal(results[0].path, 'docs/two-chunks.md')
  assert.ok(results[0].fused > results[1].fused)
})

test('дедуп по файлу: один документ не занимает весь топ', async () => {
  const index = {
    version: 3,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    files: {
      'docs/one.md': { sha: 'a', chunks: [
        { line: 1, text: 'alpha одна', vec: encodeVector([1, 0]) },
        { line: 2, text: 'alpha вторая', vec: encodeVector([0.99, 0.141]) },
      ] },
      'docs/two.md': { sha: 'b', chunks: [{ line: 1, text: 'alpha другая', vec: encodeVector([0.9, 0.435]) }] },
    },
  }
  const embed = async () => [[1, 0]]
  const results = await searchIndex('alpha', { index, top: 5, embed })
  assert.deepEqual(results.map((r) => r.path).sort(), ['docs/one.md', 'docs/two.md'])
  assert.equal(results[0].path, 'docs/one.md')
})

test('язык контента: --lang фильтрует фрагменты, поле lang в результате', async () => {
  const index = {
    version: 3,
    model: MODEL,
    chunkChars: CHUNK_CHARS,
    files: {
      'docs/ru.md': { sha: 'r', chunks: [{ line: 1, text: 'Это русский документ про проект и память', vec: encodeVector([1, 0]) }] },
      'docs/en.md': { sha: 'e', chunks: [{ line: 1, text: 'This is an English document about the project memory', vec: encodeVector([1, 0]) }] },
    },
  }
  const embed = async () => [[1, 0]]
  const both = await searchIndex('doc', { index, top: 5, embed })
  assert.equal(both.length, 2)
  assert.ok(both.every((r) => ['ru', 'en'].includes(r.lang)))
  const ru = await searchIndex('doc', { index, top: 5, lang: 'ru', embed })
  assert.equal(ru.length, 1)
  assert.equal(ru[0].path, 'docs/ru.md')
  assert.equal(ru[0].lang, 'ru')
  const en = await searchIndex('doc', { index, top: 5, lang: 'en', embed })
  assert.equal(en.length, 1)
  assert.equal(en[0].path, 'docs/en.md')
})
