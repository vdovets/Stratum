#!/usr/bin/env node
// Живые ссылки в документации: относительные пути должны существовать.
//
//   node scripts/links-check.mjs            # все Markdown-файлы из git
//   node scripts/links-check.mjs docs/…     # только перечисленные
//
// Внешние (http/https/mailto) и якоря (#…) не проверяются: сеть в CI не нужна.
// Ссылка вида `[текст](путь/файл.md#раздел)` проверяется по файлу, якорь — нет.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const LINK_RE = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/** Все относительные цели ссылок из текста Markdown. */
export function localTargets(text) {
  // Код и цитаты примеров не проверяем: там ссылки как текст.
  const stripped = String(text)
    .replace(/^\s*~~~[\s\S]*?^\s*~~~/gm, '')
    .replace(/^```[\s\S]*?^```/gm, '')
    .replace(/`[^`]*`/g, '');
  const targets = [];
  for (const match of stripped.matchAll(LINK_RE)) {
    const raw = match[1];
    if (/^(https?:|mailto:|tel:|#|\/)/i.test(raw)) continue;
    if (raw.includes('…') || raw.includes('...')) continue;
    if (/\.html?$/i.test(raw)) continue;
    targets.push(raw.split('#')[0]);
  }
  return targets.filter(Boolean);
}

/** Проверка одного файла: список мёртвых относительных ссылок. */
export function checkFile(file, root = process.cwd()) {
  const text = fs.readFileSync(file, 'utf8');
  const dead = [];
  for (const target of localTargets(text)) {
    const decoded = decodeURIComponent(target.replace(/^<|>$/g, ''));
    const resolved = path.resolve(path.dirname(file), decoded);
    if (!fs.existsSync(resolved)) dead.push({ file, target: decoded });
  }
  return dead;
}

function trackedMarkdown() {
  const out = execFileSync('git', ['ls-files', '*.md'], { encoding: 'utf8' });
  return out.split('\n').map((line) => line.trim()).filter(Boolean);
}

function main() {
  const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const files = args.length > 0 ? args : trackedMarkdown();
  const dead = files.flatMap((file) => checkFile(file));
  if (dead.length === 0) {
    console.log(`ссылки: чисто (${files.length} файлов)`);
    return;
  }
  for (const item of dead) console.log(`мёртвая ссылка: ${item.file} -> ${item.target}`);
  console.error(`всего мёртвых ссылок: ${dead.length}`);
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main();
}
