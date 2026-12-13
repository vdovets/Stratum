#!/usr/bin/env node
/**
 * @file scripts/portal-meaning.mjs
 * @role Смысловая проверка страницы через локальную Ollama: покрывает ли текст
 *       страницы то, что изменилось в коде. Советчик, не гейт.
 * @exports buildPrompt, parseVerdict, main
 *
 * Зачем: `portal-sync --check` смотрит строки и обязательные разделы, но не смысл:
 * шесть пустых строк пройдут. Локальная Ollama на сервере есть (модель `bge-m3`
 * для индекса и `qwen2.5`/другая для текста), значит можно спросить модель:
 * «этот дифф кода — покрыт ли он этим текстом страницы?» и показать ответ.
 *
 * Где работает: только там, где Ollama доступна (сервер, контейнер dsh). В CI
 * вызов пропускается — это советчик, а не проверка: блокировать PR модель не может.
 *
 *   node scripts/portal-meaning.mjs --page docs/portal/bot-features.md --base origin/main
 *   node scripts/portal-meaning.mjs --page docs/portal/bot-features.md --diff-file /tmp/d.txt
 *   OLLAMA_URL=http://172.20.0.1:11434 OLLAMA_MODEL=qwen2.5:3b ...
 *
 * Коды: 0 — модель сказала «покрыто»; 1 — «пробел»; 3 — Ollama недоступна (пропуск).
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/** Промпт: дифф кода + текст страницы → короткий вердикт. */
export function buildPrompt({ diff, pageText, pagePath }) {
  return [
    'Ты ревьюер документации. Ниже — изменение в коде продукта и текст страницы',
    'портала, которая должна это изменение объяснить человеку.',
    `Страница: ${pagePath}`,
    'Ответь ровно двумя строками:',
    'строка 1 — OK или GAP;',
    'строка 2 — одно предложение: что именно не покрыто (для GAP) или почему покрыто (для OK).',
    '',
    '=== ИЗМЕНЕНИЕ (дифф, обрезан) ===',
    String(diff).slice(0, 6000),
    '',
    '=== ТЕКСТ СТРАНИЦЫ ===',
    String(pageText).slice(0, 6000),
  ].join('\n')
}

/** Разобрать ответ: OK/GAP и пояснение. Мусор от модели считаем GAP с пояснением. */
export function parseVerdict(text) {
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean)
  const first = (lines[0] || '').toUpperCase()
  const verdict = first.startsWith('OK') ? 'OK' : first.startsWith('GAP') ? 'GAP' : 'UNKNOWN'
  return { verdict, note: lines[1] || (lines[0] || '') }
}

function gitDiff({ base, diffFile }) {
  if (diffFile) return readFileSync(diffFile, 'utf8')
  return execFileSync('git', ['diff', '--unified=2', `${base}...HEAD`, '--',
    'projects/tgbridge/src', 'projects/crypto', 'infra'], { encoding: 'utf8' })
}

async function askOllama({ prompt, url, model }) {
  const response = await fetch(`${url.replace(/\/$/, '')}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream: false, options: { temperature: 0 } }),
  })
  if (!response.ok) throw new Error('Ollama ответила ' + response.status)
  const data = await response.json()
  return data.response || ''
}

/** Вектор текста через эмбеддинг-модель (у нас bge-m3, текстовой модели нет). */
async function embed({ text, url, model }) {
  const response = await fetch(`${url.replace(/\/$/, '')}/api/embeddings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt: String(text).slice(0, 8000) }),
  })
  if (!response.ok) throw new Error('Ollama ответила ' + response.status)
  const data = await response.json()
  return data.embedding || (data.data && data.data[0] && data.data[0].embedding)
}

/** Векторы в индексе памяти — base64 float32. */
export function decodeVector(base64) {
  const buffer = Buffer.from(String(base64), 'base64')
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4)
}

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i += 1) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1)
}

/** Ближайшие к запросу фрагменты страниц портала из индекса памяти. */
export function nearest({ vector, index, filter = 'docs/portal/', limit = 5 }) {
  const out = []
  for (const [file, entry] of Object.entries(index.files || {})) {
    if (filter && !file.startsWith(filter)) continue
    for (const chunk of entry.chunks || []) {
      if (!chunk.vec) continue
      out.push({ file, line: chunk.line, text: chunk.text, score: cosine(vector, decodeVector(chunk.vec)) })
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}

export async function main(argv = process.argv.slice(2)) {
  const value = (name, def = '') => {
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : def
  }
  const page = value('--page')
  if (!page) {
    console.error('использование: node scripts/portal-meaning.mjs --page docs/portal/<страница>.md [--base origin/main] [--diff-file <файл>]')
    return 2
  }
  // Адрес как у memory-search: Ollama слушает на адресе моста, не в контейнере.
  const url = process.env.OLLAMA_URL || 'http://172.20.0.1:11434'
  const model = process.env.OLLAMA_MODEL || 'qwen2.5:3b'
  // Текстовой модели на сервере нет — режим эмбеддингов включается сам.
  const embedModel = process.env.OLLAMA_EMBED_MODEL || 'bge-m3:latest'
  const suggest = argv.includes('--suggest') || !process.env.OLLAMA_MODEL
  let pageText
  try {
    pageText = readFileSync(page, 'utf8')
  } catch {
    console.error('страница не читается: ' + page)
    return 2
  }
  const diff = gitDiff({ base: value('--base', 'origin/main'), diffFile: value('--diff-file') })
  if (!diff.trim()) {
    console.log('смысловая проверка: продуктовых правок нет — нечего сверять')
    return 0
  }
  if (suggest) {
    const indexPath = process.env.MEMORY_INDEX || '/workspace/.cache/memory-index.json'
    let index
    try {
      index = JSON.parse(readFileSync(indexPath, 'utf8'))
    } catch {
      console.log('смысловая проверка пропущена: нет индекса памяти (' + indexPath + ')')
      return 3
    }
    let vector
    try {
      vector = await embed({ text: 'Изменение кода: ' + diff, url, model: embedModel })
    } catch (error) {
      console.log('смысловая проверка пропущена: ' + error.message)
      return 3
    }
    const hits = nearest({ vector: Float32Array.from(vector), index })
    if (!hits.length) {
      console.log('смысловая проверка: в индексе памяти нет фрагментов портала')
      return 3
    }
    console.log('ближайшие места на портале:')
    for (const hit of hits) {
      const snippet = String(hit.text).replace(/\s+/g, ' ').slice(0, 90)
      console.log(`  ${hit.score.toFixed(3)} ${hit.file}:${hit.line} — ${snippet}`)
    }
    const onPage = hits.some((hit) => hit.file === page)
    console.log(onPage
      ? `вердикт: изменение ложится на ${page} — текст рядом есть`
      : `вердикт: GAP — ближе всего другие страницы, а ${page} в индексе не отзывается`)
    return onPage ? 0 : 1
  }
  let answer
  try {
    answer = await askOllama({ prompt: buildPrompt({ diff, pageText, pagePath: page }), url, model })
  } catch (error) {
    console.log('смысловая проверка пропущена: Ollama недоступна (' + error.message + ')')
    return 3
  }
  const { verdict, note } = parseVerdict(answer)
  const label = verdict === 'OK' ? 'покрыто' : verdict === 'GAP' ? 'пробел в странице' : 'ответ модели непонятен'
  console.log(`смысловая проверка (${model}): ${label} — ${note}`)
  return verdict === 'OK' ? 0 : 1
}

if (process.argv[1] && process.argv[1].endsWith('portal-meaning.mjs')) {
  main().then((code) => { process.exitCode = code })
}
