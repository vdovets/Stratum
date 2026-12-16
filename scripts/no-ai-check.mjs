#!/usr/bin/env node
// no-ai-check — CLI-обёртка над ядром плагина @stratum/no-ai-window.
// Печатает «красное окно» решения по тексту просьбы владельца.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyRequest, buildWindow, formatWindow } from '../infra/dsh-no-ai-window/core.mjs'

export { classifyRequest, buildWindow, formatWindow }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'docs', 'tasks', 'savings-baseline.json')

function argvOptions(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') { out.json = true; continue }
    if (a === '--request' || a === '--file') { out[a.slice(2)] = argv[i + 1] || ''; i += 1; continue }
    if (a === '--help' || a === '-h') { out.help = true; continue }
    out.error = 'неизвестный аргумент ' + a
  }
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opts = argvOptions(process.argv.slice(2))
  if (opts.help) {
    console.log('использование: node scripts/no-ai-check.mjs --request "<текст>" | --file <файл> [--json]')
    process.exit(0)
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); process.exit(2) }
  let text = opts.request || ''
  if (opts.file) {
    if (!existsSync(opts.file)) { console.error('нет файла: ' + opts.file); process.exit(2) }
    text = readFileSync(opts.file, 'utf8')
  }
  if (!String(text).trim()) { console.error('нужен --request или --file с текстом'); process.exit(2) }
  let avgPrompt
  try { avgPrompt = Number(JSON.parse(readFileSync(BASELINE, 'utf8')).totals?.avgPrompt) || undefined } catch { /* default */ }
  const w = buildWindow(text, { avgPrompt })
  console.log(opts.json ? JSON.stringify(w, null, 2) : formatWindow(w))
}
