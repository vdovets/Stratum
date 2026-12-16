#!/usr/bin/env node
// Скачивание DMARC-вложений из ящика через spiral-gateway (yandex_mail MCP) без ИИ.
// Использование: node scripts/dmarc-fetch.mjs <каталог> [since ISO]
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const GW = process.env.MCP_GATEWAY_URL || 'http://spiral-gateway:8413/mcp'
async function call(tool, args) {
  const res = await fetch(GW, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'mcp_call', arguments: { server: 'yandex_mail', tool, arguments: args } } }) })
  const j = await res.json()
  const text = ((j.result && j.result.content) || []).map((x) => x.text || '').join('')
  if (j.error) throw new Error(j.error.message || 'gateway error')
  if (text.startsWith('{')) { try { return JSON.parse(text) } catch { /* fall */ } }
  return { raw: text }
}

async function main() {
  const dir = process.argv[2] || '/tmp/dmarc-reports'
  const since = process.argv[3] || '2026-12-12T00:00:00+03:00'
  mkdirSync(dir, { recursive: true })
  const folders = await call('mail.list_folders', {})
  const ids = (folders.items || []).map((f) => f.folder_id).filter(Boolean)
  const candidates = []
  for (const folder_id of ids) {
    try {
      const list = await call('mail.list_messages_in_folder', { folder_id, limit: 100, min_received_at: since })
      for (const m of list.items || []) {
        const subject = String(m.subject || '')
        if (/dmarc|report domain/i.test(subject)) candidates.push(m)
      }
    } catch { /* чужая папка/нет доступа */ }
  }
  console.log(`Найдено писем-кандидатов DMARC: ${candidates.length}`)
  let saved = 0
  for (const m of candidates) {
    let msg
    try { msg = await call('mail.get_message', { message_id: m.message_id }) } catch { continue }
    const atts = []
    const walk = (o) => {
      if (!o || typeof o !== 'object') return
      if (Array.isArray(o)) { o.forEach(walk); return }
      const name = o.name || o.filename || o.file_name
      const url = o.url || o.download_url || o.href || o.link
      if (name && /\.(xml|gz|zip)$/i.test(name) && url) atts.push({ name, url })
      for (const k of Object.keys(o)) walk(o[k])
    }
    walk(msg)
    for (const a of atts) {
      try {
        const r = await fetch(a.url)
        if (!r.ok) continue
        const buf = Buffer.from(await r.arrayBuffer())
        const safe = a.name.replace(/[^\w.-]/g, '_')
        writeFileSync(path.join(dir, safe), buf)
        saved += 1
        console.log(`saved ${safe} (${buf.length} B)`)
      } catch { /* пропуск битого вложения */ }
    }
  }
  console.log(`DMARC-вложений скачано: ${saved} (${dir})`)
  if (saved === 0) console.log('отчётов нет')
}
main().catch((e) => { console.error('dmarc-fetch:', String(e.message || e)); process.exit(1) })
