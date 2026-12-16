#!/usr/bin/env node
// Локальный мини-ИИ на сервере (Ollama, модель по умолчанию qwen2.5:1.5b-instruct).
// Использование: node scripts/local-ai.mjs "вопрос" | --file <файл> [--model M] [--num-predict 200] [--timeout-ms 12000] [--out файл]
// Сервер: OLLAMA_URL (по умолчанию http://172.20.0.1:11434), модель — LOCAL_AI_MODEL/--model.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export function buildPayload(prompt, { model = 'qwen2.5:1.5b-instruct', numPredict = 200, system = 'Ты — краткий помощник по эксплуатации сервера. Отвечай по-русски, по делу, 3–5 предложений.' } = {}) {
  return {
    model,
    stream: false,
    options: { num_predict: numPredict, temperature: 0.2 },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: String(prompt || '').slice(0, 12000) },
    ],
  }
}

export async function askOllama(prompt, opts = {}) {
  const url = (opts.url || process.env.OLLAMA_URL || 'http://172.20.0.1:11434').replace(/\/$/, '') + '/api/chat'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 180000)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(buildPayload(prompt, opts)), signal: controller.signal })
    if (!res.ok) throw new Error(`ollama HTTP ${res.status}`)
    const j = await res.json()
    return String(j.message?.content || '').trim()
  } finally { clearTimeout(timer) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const argv = process.argv.slice(2)
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
  const file = val('--file')
  const out = val('--out')
  const model = val('--model') || process.env.LOCAL_AI_MODEL || 'qwen2.5:1.5b-instruct'
  const numPredict = Number(val('--num-predict') || 250)
  const timeoutMs = Number(val('--timeout-ms') || 180000)
  let prompt = file ? readFileSync(file, 'utf8') : argv.filter((x) => !x.startsWith('--') && x !== file && x !== out && x !== model && x !== String(numPredict)).join(' ')
  if (!prompt.trim()) { console.error('нужен вопрос или --file <файл>'); process.exit(2) }
  try {
    const answer = await askOllama(prompt, { model, numPredict, timeoutMs })
    if (out) { writeFileSync(out, answer + '\n'); console.log(`ответ записан: ${out}`) } else console.log(answer)
  } catch (e) { console.error('локальный ИИ недоступен:', String(e.message || e)); process.exit(1) }
}
