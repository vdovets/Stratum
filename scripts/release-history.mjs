#!/usr/bin/env node
// release-history — собирает /history.html и /en/history.html из docs/public/versions*.md.
//
// Источник правды — таблица в markdown (docs/public/versions.md и versions.en.md).
// Скрипт вызывается деплоем сайта: он кладёт страницы в каталог сборки, поэтому
// в git лежит только markdown, а не его копия в HTML.
//
//   node scripts/release-history.mjs [--out infra/spiral-site/html]
//
// Ограничения намеренные: без зависимостей, без JS, только таблица и простой
// markdown (заголовки, списки, inline-code, жирный, ссылки). Если формат источника
// поменяется, скрипт упадёт громко, а не нарисует пустую страницу.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCES = {
  ru: join(ROOT, 'docs/public/versions.md'),
  en: join(ROOT, 'docs/public/versions.en.md'),
}

function opt(argv, name, def) {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}

function esc(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Inline-markdown: код, жирный, ссылки. Порядок важен: код раньше ссылок. */
function inline(text, { link = true } = {}) {
  let out = esc(text)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  if (link) {
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
      if (!/^(https?:|mailto:|\/|#)/.test(href)) return m
      const ext = /^https?:/.test(href) ? ' rel="noopener"' : ''
      return `<a href="${esc(href)}"${ext}>${label}</a>`
    })
  }
  return out
}

/** Разбирает markdown: заголовок, вступление, таблица, остальное. */
function parse(markdown, lang) {
  const lines = markdown.split(/\r?\n/)
  let title = ''
  let i = 0
  while (i < lines.length && !lines[i].startsWith('#')) i += 1
  if (i === lines.length) throw new Error(`${lang}: нет заголовка`)
  title = lines[i].replace(/^#\s+/, '').trim()
  i += 1

  const before = []
  while (i < lines.length && !lines[i].trim().startsWith('|')) {
    if (lines[i].trim()) before.push(lines[i].trim())
    i += 1
  }
  if (i === lines.length) throw new Error(`${lang}: нет таблицы версий`)

  const table = []
  while (i < lines.length && lines[i].trim().startsWith('|')) {
    table.push(lines[i].trim())
    i += 1
  }

  const rows = table
    .filter((line) => !/^\|\s*-{2,}/.test(line))
    .map((line) => line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()))
  if (rows.length < 2) throw new Error(`${lang}: таблица без строк`)
  const [head, ...body] = rows
  if (head.length !== 4 || body.some((row) => row.length !== 4)) {
    throw new Error(`${lang}: в таблице должно быть четыре колонки`)
  }

  const after = lines.slice(i)
  return { title, before, head, body, after }
}

const LABELS = {
  ru: {
    lang: 'ru', other: 'en', nav: 'EN', back: '← На главную', title: 'История версий',
    lead: 'Что и когда появилось в контуре — от первого портала до текущей сборки.',
    source: 'Источник — <code>docs/public/versions.md</code>; страница собрана скриптом, руками не правится.',
    foot: 'Spiral Stratum · история версий',
  },
  en: {
    lang: 'en', other: 'ru', nav: 'RU', back: '← Home', title: 'Version history',
    lead: 'What appeared in the contour, from the first portal to the current build.',
    source: 'Source — <code>docs/public/versions.en.md</code>; the page is generated, not edited by hand.',
    foot: 'Spiral Stratum · version history',
  },
}

const CSS = `
:root { --bg:#0b1020; --panel:#121a2f; --line:#243252; --text:#e8edf8; --muted:#9aa8c4; --accent:#7aa2ff; --good:#6ee7b7; }
* { box-sizing:border-box; }
body { margin:0; font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; color:var(--text);
  background:radial-gradient(900px 500px at 80% -10%, rgba(122,162,255,.22), transparent 60%), var(--bg); }
a { color:var(--accent); text-decoration:none; } a:hover { text-decoration:underline; }
.wrap { max-width:1060px; margin:0 auto; padding:0 20px; }
header { padding:22px 0; }
.nav { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
.brand { display:flex; align-items:center; gap:10px; font-weight:650; }
.brand img { width:34px; height:34px; }
.back { color:var(--muted); font-size:14px; }
.lang { border:1px solid var(--line); border-radius:8px; padding:4px 10px; font-size:13px; color:var(--text); }
main { padding:34px 0 50px; }
.kicker { color:var(--good); font-size:13px; letter-spacing:.12em; text-transform:uppercase; }
h1 { font-size:clamp(28px,4.6vw,44px); line-height:1.12; margin:12px 0 12px; letter-spacing:-.02em; }
.lead { color:var(--muted); font-size:clamp(16px,2.2vw,19px); max-width:760px; margin:0 0 26px; }
table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:14px; overflow:hidden; }
thead th { text-align:left; font:11px/1.4 ui-monospace,Consolas,monospace; letter-spacing:.1em; text-transform:uppercase;
  color:var(--muted); padding:12px 14px; border-bottom:1px solid var(--line); }
tbody td { padding:14px; border-top:1px solid var(--line); vertical-align:top; }
tbody td:first-child { white-space:nowrap; color:var(--good); font:13px/1.5 ui-monospace,Consolas,monospace; }
tbody td:nth-child(2) { white-space:nowrap; }
tbody td:last-child { color:var(--muted); font-size:13.5px; }
tbody tr:first-child td { border-top:0; }
code { font:13px ui-monospace,Consolas,monospace; background:#0d1426; border:1px solid var(--line); border-radius:4px; padding:1px 5px; }
h2 { font-size:20px; margin:32px 0 10px; }
p, li { max-width:80ch; }
ul { color:var(--muted); padding-left:20px; }
footer { border-top:1px solid var(--line); margin-top:34px; padding:20px 0 40px; color:var(--muted);
  font:13px/1.5 ui-monospace,Consolas,monospace; display:flex; justify-content:space-between; gap:14px; flex-wrap:wrap; }
@media (max-width:720px) { table, thead, tbody, tr, td, th { display:block; } thead { display:none; }
  tbody tr { border-top:1px solid var(--line); padding:8px 0; } tbody td { border:0; padding:4px 14px; }
  tbody td:first-child { padding-top:12px; } tbody td:nth-child(2) { white-space:normal; } }
`

/** Остаток markdown после таблицы: h2, списки, абзацы. Строки-переносы склеиваются. */
function renderAfter(lines) {
  const out = []
  let para = []
  let item = null
  let list = false
  const flushPara = () => {
    if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = [] }
  }
  const flushItem = () => {
    if (item !== null) { out.push(`<li>${inline(item)}</li>`); item = null }
  }
  const closeList = () => { flushItem(); if (list) { out.push('</ul>'); list = false } }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { flushPara(); closeList(); continue }
    if (line.startsWith('## ')) {
      flushPara(); closeList()
      out.push(`<h2>${inline(line.slice(3))}</h2>`)
      continue
    }
    if (line.startsWith('- ')) {
      flushPara(); flushItem()
      if (!list) { out.push('<ul>'); list = true }
      item = line.slice(2)
      continue
    }
    // Продолжение абзаца или пункта списка — одна мысль может занимать несколько строк.
    if (item !== null) item += ' ' + line
    else para.push(line)
  }
  flushPara(); closeList()
  return out.join('\n')
}

function render(doc, lang) {
  const label = LABELS[lang]
  const base = lang === 'en' ? 'https://spiral.stratum.is/en/' : 'https://spiral.stratum.is/'
  const otherHref = lang === 'en' ? '../history.html' : 'en/history.html'
  const head = doc.head.map((cell) => `<th scope="col">${inline(cell, { link: false })}</th>`).join('')
  const body = doc.body.map((row) => '<tr>' + row.map((cell, idx) => {
    const tag = idx === 1 ? 'th scope="row"' : 'td'
    return `<${tag}>${inline(cell)}</${tag}>`
  }).join('') + '</tr>').join('\n')
  return `<!doctype html>
<html lang="${label.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)} — Spiral Stratum</title>
<meta name="description" content="${esc(label.lead)}">
<link rel="icon" href="${lang === 'en' ? '../favicon.svg' : 'favicon.svg'}" type="image/svg+xml">
<link rel="alternate" hreflang="ru" href="https://spiral.stratum.is/history.html">
<link rel="alternate" hreflang="en" href="https://spiral.stratum.is/en/history.html">
<link rel="canonical" href="${base}history.html">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="nav">
      <div class="brand"><img src="${lang === 'en' ? '../logo.svg' : 'logo.svg'}" alt="" width="34" height="34"> Spiral Stratum</div>
      <nav aria-label="Navigation">
        <a class="back" href="${lang === 'en' ? '../' : './'}">${label.back}</a>
        <a class="lang" href="${otherHref}" hreflang="${label.other}" lang="${label.other}">${label.nav}</a>
      </nav>
    </div>
  </header>
  <main>
    <div class="kicker">${label.title}</div>
    <h1>${esc(doc.title)}</h1>
    <p class="lead">${inline(doc.before.join(' '))}</p>
    <h2>${label.title}</h2>
    <table>
      <thead><tr>${head}</tr></thead>
      <tbody>
${body}
      </tbody>
    </table>
    ${renderAfter(doc.after)}
    <p class="lead">${label.source}</p>
  </main>
  <footer><span>${label.foot}</span><span>${new Date().toISOString().slice(0, 10)}</span></footer>
</div>
</body>
</html>
`
}

const out = resolve(ROOT, opt(process.argv, '--out', 'infra/spiral-site/html'))
const pages = {}
for (const lang of ['ru', 'en']) {
  const doc = parse(readFileSync(SOURCES[lang], 'utf8'), lang)
  pages[lang] = render(doc, lang)
}
mkdirSync(join(out, 'en'), { recursive: true })
writeFileSync(join(out, 'history.html'), pages.ru)
writeFileSync(join(out, 'en', 'history.html'), pages.en)
console.log(`history: ${join(out, 'history.html')} + en/history.html (${pages.ru.length + pages.en.length} байт)`)
