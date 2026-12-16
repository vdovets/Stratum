// Ядро недельного стража AGENTS.md: размер, разделы, тренд, отчёт. Без сети и модели.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const MAX_BYTES = 16384
export const MAX_LINES = 160
export const MAX_SECTION_BYTES = 2048
export const BYTES_PER_TOKEN = 3.8

export function analyzeAgents(text) {
  const bytes = Buffer.byteLength(text, 'utf8')
  const lines = text.split('\n').length
  const parts = text.split(/(?:^|\n)## /).slice(1)
  const sections = parts.map((p) => ({ name: p.split('\n')[0], size: Buffer.byteLength('## ' + p, 'utf8'), body: p }))
    .sort((a, b) => b.size - a.size)
  const tooBig = sections.filter((s) => s.size > MAX_SECTION_BYTES)
  const noLink = sections.filter((s) => s.size > 500 && !s.body.includes(']('))
  const bytesOver = Math.max(0, bytes - MAX_BYTES)
  return {
    bytes,
    tokens: Math.round(bytes / BYTES_PER_TOKEN),
    lines,
    maxLines: MAX_LINES,
    sections: sections.length,
    top: sections.slice(0, 5),
    tooBig,
    noLink,
    ok: bytes <= MAX_BYTES && lines <= MAX_LINES && tooBig.length === 0,
    bytesOver,
  }
}

export function historySizes({ root = process.cwd(), limit = 5 } = {}) {
  const out = []
  try {
    const hashes = execFileSync('git', ['log', `-${limit}`, '--format=%h', '--', 'AGENTS.md'], { cwd: root, encoding: 'utf8' })
      .split('\n').filter(Boolean)
    for (const hash of hashes) {
      const text = execFileSync('git', ['show', `${hash}:AGENTS.md`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      out.push({ hash, bytes: Buffer.byteLength(text, 'utf8') })
    }
  } catch { /* не git — пустая история */ }
  return out
}

export function buildReport(a, history = []) {
  const lines = []
  lines.push(`🧮 Диета AGENTS.md: ${a.bytes} байт ≈ ${a.tokens} токенов, ${a.lines}/${a.maxLines} строк, ${a.sections} разделов`)
  lines.push(`Лимит: ${MAX_BYTES} байт, 160 строк, секция ≤ ${MAX_SECTION_BYTES} байт; вердикт: ${a.ok ? 'в норме' : 'РАЗДУТ'}`)
  lines.push('')
  lines.push('Крупнейшие разделы:')
  for (const s of a.top) lines.push(`  ${String(s.size).padStart(5)} байт — ${s.name}`)
  if (a.tooBig.length) {
    lines.push('', 'Сверх лимита секции (перенести детали в docs/agents-details.md):')
    for (const s of a.tooBig) lines.push(`  ${s.size} байт — ${s.name}`)
  }
  if (a.noLink.length) {
    lines.push('', 'Больше 500 байт без ссылки (кандидат на одну строку + ссылку):')
    for (const s of a.noLink) lines.push(`  ${s.size} байт — ${s.name}`)
  }
  if (history.length) {
    lines.push('', 'История размера: ' + history.map((h) => `${h.hash.slice(0, 7)} ${h.bytes}`).join(' → '))
  }
  lines.push('', 'Отчёт без ИИ: scripts/agents-diet.mjs; подробности — docs/no-ai-first.md')
  return lines.join('\n')
}

export function shortText(a) {
  return `🧮 AGENTS.md: ${a.bytes} байт ≈ ${a.tokens} токенов, ${a.lines}/${a.maxLines} строк, ${a.sections} разд. — ${a.ok ? 'в норме' : `РАЗДУТ (+${a.bytesOver} байт, секций сверх лимита ${a.tooBig.length})`}`
}

export function readAgents(root = process.cwd()) {
  return analyzeAgents(readFileSync(join(root, 'AGENTS.md'), 'utf8'))
}
