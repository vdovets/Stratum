#!/usr/bin/env node
// Черновик страницы портала «Сверка»: docs/recon/*.md -> docs/portal/recon.html.
// Собирается node, потому что python3 в контейнере агента нет (см. docs/recon/gaps.md #12).
// Пока не подключён к build.py: формат страницы (отдельная или блок) решается владельцем.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = ['matrix.md', 'gaps.md'];
const OUT = join(ROOT, 'docs', 'portal', 'recon.html');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

function render(md) {
  const out = [];
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const level = Math.min(6, line.match(/^#+/)[0].length + 1);
      out.push(`<h${level}>${inline(line.replace(/^#+\s*/, ''))}</h${level}>`);
      continue;
    }
    if (line.startsWith('>')) {
      out.push(`<p class="lead">${inline(line.replace(/^>\s*/, ''))}</p>`);
      continue;
    }
    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      i--;
      const cells = rows.map((r) => r.split('|').slice(1, -1).map((c) => c.trim()));
      const head = cells[0].map((c) => `<th>${inline(c)}</th>`).join('');
      const body = cells.slice(2).map((r) =>
        '<tr>' + r.map((c) => {
          const cls = /^(✅|⚠️|❌|➖|❓)$/.test(c) ? ' class="st"' : '';
          return `<td${cls}>${inline(c)}</td>`;
        }).join('') + '</tr>');
      out.push(`<table><thead><tr>${head}</tr></thead><tbody>${body.join('')}</tbody></table>`);
      continue;
    }
    if (/^[-*]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(/^[-*]\s/, ''))}</li>`);
      i--;
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(/^\d+\.\s/, ''))}</li>`);
      i--;
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    out.push(`<p>${inline(line)}</p>`);
  }
  return out.join('\n');
}

const body = SRC.map((f) => render(readFileSync(join(ROOT, 'docs', 'recon', f), 'utf8'))).join('\n');

const html = `<!doctype html><html lang=ru><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>Сверка — Stratum</title><link rel=stylesheet href=style.css>
<style>.st{font:16px/1.2 ui-monospace,Consolas,monospace;text-align:center;width:2em}</style></head>
<body><div class=wrap><div class=shell>
<aside class="sidenav"><div class="navtitle">навигатор</div>
<details open><summary>Проект</summary><ul>
<li><a href="index.html">панель</a></li>
<li class=active><a href="recon.html">сверка</a></li>
<li><a href="resources.html">ресурсы</a></li>
<li><a href="infra.html">инфраструктура</a></li>
</ul></details></aside>
<main>
<header><h1><a href=index.html>Stratum</a></h1>
<div class=sub>сверка контура · 2026-12-03 · СВЕРКА-1</div></header>
${body}
<footer>внутренняя панель · доступ по списку · <a href="https://offlinenet.tech">журнал</a></footer>
</main></div></div></body></html>`;

writeFileSync(OUT, html);
console.log(`recon.html: ${(html.length / 1024).toFixed(1)} КБ`);
