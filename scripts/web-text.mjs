#!/usr/bin/env node
// web-text — читаемый текст веб-страницы без браузера и модели (0 токенов).
// Использование:
//   node scripts/web-text.mjs <url>
//   node scripts/web-text.mjs <url> --out inbox/web/page.txt --stats
//   node scripts/web-text.mjs <url> --query "цена" [--out файл] [--links]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…',
}

export function decodeEntities(text) {
  return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, group) => {
    if (group[0] === '#') {
      const code = group[1].toLowerCase() === 'x' ? parseInt(group.slice(2), 16) : parseInt(group.slice(1), 10)
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match
      return String.fromCodePoint(code)
    }
    return ENTITIES[group.toLowerCase()] ?? match
  })
}

function stripTags(html) {
  return html.replace(/<[^>]*>/g, ' ')
}

export function extractTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)
  return match ? decodeEntities(stripTags(match[1])).replace(/\s+/g, ' ').trim() : ''
}

export function htmlToText(html) {
  let text = String(html || '')
  text = text.replace(/<!--[\s\S]*?-->/g, ' ')
  text = text.replace(/<(script|style|noscript|template|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  text = text.replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article)[^>]*>/gi, '\n')
  text = text.replace(/<[^>]+>/g, ' ')
  text = decodeEntities(text)
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractLinks(html, base = '') {
  const links = []
  const seen = new Set()
  for (const match of String(html || '').matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const raw = decodeEntities(match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!raw || raw.startsWith('#') || /^(javascript|mailto|tel):/i.test(raw)) continue
    let url
    try { url = new URL(raw, base || undefined).href } catch { continue }
    if (!/^https?:/i.test(url) || seen.has(url)) continue
    seen.add(url)
    links.push(url)
  }
  return links
}

export async function fetchPage(url, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const res = await fetchImpl(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'stratum-web-text/1' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} для ${url}`)
  const html = await res.text()
  const text = htmlToText(html)
  const scripts = (html.match(/<script\b/gi) || []).length
  return {
    url,
    title: extractTitle(html),
    text,
    links: extractLinks(html, url),
    status: res.status,
    htmlBytes: Buffer.byteLength(html),
    chars: text.length,
    scripts,
    jsLikely: scripts > 0 && text.length < 300,
  }
}

function argOf(name) {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const url = process.argv[2]
  if (!url || url.startsWith('--')) {
    console.error('использование: node scripts/web-text.mjs <url> [--out файл] [--stats] [--query "слово"] [--links] [--stdout]')
    process.exit(2)
  }
  let page
  try {
    page = await fetchPage(url)
  } catch (e) {
    console.error('web-text: ' + (e && e.message ? e.message : e))
    process.exit(1)
  }
  if (page.jsLikely) console.error('web-text: похоже, контент рисуется JS — нужен API/браузер, текст может быть неполным')
  const out = argOf('--out')
  if (out) {
    const abs = path.resolve(out)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, page.text + '\n')
  }
  const stats = {
    url: page.url,
    status: page.status,
    title: page.title,
    chars: page.chars,
    htmlBytes: page.htmlBytes,
    links: page.links.length,
    scripts: page.scripts,
    jsLikely: page.jsLikely,
    out: out || null,
  }
  let printed = false
  const query = argOf('--query')
  if (query) {
    const hits = page.text.split('\n').filter((line) => line.toLowerCase().includes(query.toLowerCase())).slice(0, 40)
    console.log(hits.length ? hits.join('\n') : '(не найдено)')
    printed = true
  }
  if (process.argv.includes('--links')) {
    for (const link of page.links) console.log(link)
    printed = true
  }
  if (process.argv.includes('--stats')) {
    console.log(JSON.stringify(stats, null, 2))
    printed = true
  }
  if (!printed && out && !process.argv.includes('--stdout')) {
    console.log(JSON.stringify(stats, null, 2))
    printed = true
  }
  if (!printed) console.log(page.text)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
