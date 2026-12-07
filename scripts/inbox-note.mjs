#!/usr/bin/env node
// Разбор экспорта Comet/Perplexity в JSON-заметку research inbox (слайс 1).
//
//   node scripts/inbox-note.mjs --file inbox/<экспорт>.md [--out <путь>] [--dry-run]
//
// Что делает: читает Markdown-экспорт, вытаскивает заголовок, source_url (первая
// внешняя ссылка из сносок), выжимку, claims (пункты с жирным началом), теги;
// пишет заметку с summary_source: perplexity, verified: false.
// raw_text из экспорта НЕ сохраняется никогда — это правило, а не настройка.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sanitize } from './second-opinion.mjs';

const LIMITS = { summary: 1500, claim: 300, claims: 15, tags: 10, title: 200 };

function clean(text) {
  return String(text ?? '')
    .replace(/\[\^\d+_\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtml(text) {
  return String(text ?? '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<div[^>]*>.*?<\/div>/gis, '')
    .replace(/<[^>]+>/g, '');
}

/** Ссылки из сносок: `[^1_1]: https://…` (фрагмент comet-… отрезаем). */
export function extractSources(text) {
  const sources = [];
  const re = /^\[\^\d+_\d+\]:\s*(\S+)\s*$/gm;
  for (const match of String(text).matchAll(re)) {
    const url = match[1].replace(/\\#/g, '#').replace(/#comet-[0-9a-f.]+/i, '').trim();
    if (/^https?:\/\//i.test(url) && !sources.includes(url)) sources.push(url);
  }
  return sources;
}

function isPerplexity(url) {
  return /(^|\.)perplexity\.ai\//i.test(url);
}

/**
 * Чистый разбор: текст экспорта → заметка. Без записи на диск.
 * raw_text не возвращается вовсе — только выжимка и claims.
 */
export function parseExport(text, { file = '', createdAt = new Date() } = {}) {
  const raw = String(text ?? '');
  const withoutFootnotes = raw.replace(/^\[\^\d+_\d+\]:.*$/gm, '');
  const body = stripHtml(withoutFootnotes).replace(/<div[^>]*>/gi, '');

  const titleMatch = body.match(/^#\s+(.+)$/m);
  const title = sanitize(clean(titleMatch?.[1] ?? path.basename(file, '.md')))
    .text.slice(0, LIMITS.title);

  const sources = extractSources(raw);
  const external = sources.find((url) => !isPerplexity(url)) ?? null;
  const perplexity = sources.find(isPerplexity) ?? null;

  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block && !/^#/.test(block) && !/^[-*]\s/.test(block) && !/^---/.test(block))
    .map((block) => sanitize(clean(block)).text)
    .filter((block) => block.length >= 40);

  const summary = paragraphs.join('\n\n').slice(0, LIMITS.summary);

  const claims = [];
  for (const line of body.split('\n')) {
    const match = line.match(/^\s*[-*]\s+\*\*(.+?):\*\*\s*(.+)$/);
    if (!match) continue;
    if (/^(теги|tags|источники|sources|ссылки)$/i.test(match[1].trim())) continue;
    const claim = sanitize(clean(`${match[1]}: ${match[2]}`)).text.slice(0, LIMITS.claim);
    if (claim && !claims.includes(claim)) claims.push(claim);
    if (claims.length >= LIMITS.claims) break;
  }

  const tags = [...new Set((sanitize(clean(body)).text.match(/#[A-Za-zА-Яа-я0-9_-]{2,30}/g) ?? []))].slice(0, LIMITS.tags);

  const seed = `${title}|${external ?? ''}|${path.basename(file)}`;
  const id = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12);

  return {
    id,
    created_at: createdAt.toISOString(),
    title,
    source_url: external,
    perplexity_url: perplexity,
    summary,
    claims,
    tags,
    summary_source: 'perplexity',
    verified: false,
    verified_by: null,
    imported_from: path.basename(file) || null,
    // raw_text из экспорта Perplexity не храним принципиально.
  };
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const name = arg.slice(2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      args[name] = true;
      continue;
    }
    args[name] = value;
    index += 1;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.file || typeof args.file !== 'string') {
    console.error('нужен --file <путь к экспорту .md>');
    process.exit(2);
  }
  const file = path.resolve(args.file);
  const text = fs.readFileSync(file, 'utf8');
  const note = parseExport(text, { file });
  const out = path.resolve(typeof args.out === 'string' && args.out ? args.out : `projects/crypto/data/research/${note.id}.json`);
  if (args['dry-run']) {
    console.log(JSON.stringify(note, null, 2));
    return;
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(note, null, 2)}\n`, { mode: 0o600 });
  console.log(`заметка: ${out} (${note.id}, claims ${note.claims.length}, source ${note.source_url ?? '—'})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main();
}
