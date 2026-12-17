/**
 * @file src/features/tag-index.js
 * @role Индекс сообщений по явным хэштегам: что бот видел в темах и в зеркале
 *       из веба (`data/tag-index.json`, cap 2000, атомарная запись).
 * @exports CAP, filePath, extractTags, record, list, lastSource, counts, size, entries, reset
 * @uses config, store (только путь данных)
 * @invariants Читаем только то, что бот видел сам: ни истории, ни чужих чатов.
 *             Сообщения без хэштегов не индексируются; URL и код-блоки игнорируются;
 *             дубль `chat:thread:messageId:tag` не плодит запись; при переполнении
 *             вытесняются самые старые; файл пишется через tmp+rename с правами 600.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { TAGS_DATA_DIR } = require('../config');

const CAP = 2000;
const SNIPPET = 80;

let cache = null;

function filePath() {
  return process.env.BRIDGE_TAG_INDEX_FILE || path.join(TAGS_DATA_DIR, 'tag-index.json');
}

function emptyModel() {
  return { version: 1, entries: [] };
}

function load() {
  if (cache) return cache;
  try {
    const data = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
    if (data && data.version === 1 && Array.isArray(data.entries)) {
      cache = { version: 1, entries: data.entries.filter((e) => e && e.tag) };
    } else {
      cache = emptyModel();
    }
  } catch {
    cache = emptyModel();
  }
  return cache;
}

function save() {
  const model = cache || emptyModel();
  const file = filePath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(model), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error('tag-index: запись:', e.message);
  }
}

/** Сбросить память (тесты и перечитывание файла). */
function reset() { cache = null; }

/**
 * Вырезать то, где `#` не является тегом: код-блоки, инлайн-код, URL и цели
 * markdown-ссылок. Заголовки `# Заголовок` тоже не тег — тег начинается с буквы.
 */
function cleanText(text) {
  let out = String(text == null ? '' : text);
  out = out.replace(/```[\s\S]*?```/g, ' ');
  out = out.replace(/`[^`\n]*`/g, ' ');
  out = out.replace(/https?:\/\/\S+/gi, ' ');
  out = out.replace(/\bwww\.\S+/gi, ' ');
  out = out.replace(/(^|\s)t\.me\/\S+/gi, ' ');
  out = out.replace(/\]\([^)]*\)/g, ']');
  return out;
}

/**
 * Явные хэштеги сообщения: `#тег`, RU/EN, граница слова, 1–32 символа.
 * Возвращает канонические имена без `#`, без повторов, в порядке появления.
 */
function extractTags(text) {
  const clean = cleanText(text);
  const out = [];
  const re = /(^|[^\p{L}\p{N}_#])#([\p{L}\p{N}_-]{1,32})(?![\p{L}\p{N}_-])/gu;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const tag = m[2].toLowerCase();
    if (!tag || out.includes(tag)) continue;
    out.push(tag);
  }
  return out;
}

/** id сообщения: число или строка (`legacy-message:…` из журнала веба) — оба годится. */
function normalizeId(value) {
  if (typeof value === 'string') {
    const text = value.trim();
    return text || 0;
  }
  return Number(value) || 0;
}

function snippetOf(text) {
  const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return clean.length > SNIPPET ? clean.slice(0, SNIPPET - 1) + '…' : clean;
}

/** Ключ дедупа: одно сообщение — одна запись на тег. */
function keyOf(entry) {
  return `${entry.chatId}:${entry.threadId}:${entry.messageId}:${entry.tag}`;
}

/**
 * Записать хэштеги сообщения, которое бот видел.
 * @param {{chatId:number, threadId:number, messageId:number|string, sessionId?:string,
 *          ts?:number, text:string, source?:'tg'|'web'|'api'}} input
 * @returns {{added:string[], skipped:string[]}}
 */
function record(input = {}) {
  const tags = extractTags(input.text);
  if (!tags.length) return { added: [], skipped: [] };
  const model = load();
  const messageId = normalizeId(input.messageId);
  if (!messageId) return { added: [], skipped: tags };
  const known = new Set(model.entries.map(keyOf));
  const added = [];
  const skipped = [];
  for (const tag of tags) {
    const entry = {
      tag,
      chatId: Number(input.chatId) || 0,
      threadId: Number(input.threadId) || 0,
      messageId,
      sessionId: String(input.sessionId || ''),
      ts: Number(input.ts) || Date.now(),
      snippet: snippetOf(input.text),
      source: input.source === 'web' || input.source === 'api' ? input.source : 'tg',
    };
    if (known.has(keyOf(entry))) { skipped.push(tag); continue; }
    known.add(keyOf(entry));
    model.entries.push(entry);
    added.push(tag);
  }
  if (added.length) {
    if (model.entries.length > CAP) model.entries.splice(0, model.entries.length - CAP);
    save();
  }
  return { added, skipped };
}

/**
 * Записи индекса, новые сверху.
 * @param {{tag?:string, chatId?:number, threadId?:number, sessionId?:string,
 *          page?:number, pageSize?:number}} [query]
 */
function list(query = {}) {
  const tag = String(query.tag || '').toLowerCase().replace(/^#/, '');
  const pageSize = Math.min(Math.max(Number(query.pageSize) || 50, 1), 200);
  const page = Math.max(Number(query.page) || 1, 1);
  let rows = load().entries.slice();
  if (tag) rows = rows.filter((e) => e.tag === tag);
  if (query.chatId !== undefined) rows = rows.filter((e) => e.chatId === Number(query.chatId));
  if (query.threadId !== undefined) rows = rows.filter((e) => e.threadId === Number(query.threadId));
  if (query.sessionId) rows = rows.filter((e) => e.sessionId === String(query.sessionId));
  rows.sort((a, b) => (b.ts - a.ts) || String(b.messageId).localeCompare(String(a.messageId)));
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const items = rows.slice((page - 1) * pageSize, page * pageSize);
  return { items, total, page, pages, pageSize };
}

/** Последний источник сообщений темы: web/tg/'' — из чего считать авто-тег. */
function lastSource(chatId, threadId) {
  let last = null;
  for (const entry of load().entries) {
    if (entry.chatId !== Number(chatId) || entry.threadId !== (Number(threadId) || 0)) continue;
    if (!last || entry.ts >= last.ts) last = entry;
  }
  return last ? last.source : '';
}

/**
 * Последние источники всех тем одним проходом: `chat:thread → web|tg`.
 * Нужен экспорту на сотни тем — иначе `lastSource` перебирал бы индекс на каждую
 * (N+1 на каждый `GET /tags/export`, а его опрашивают раз в минуту).
 */
function lastSources() {
  const newest = new Map();
  for (const entry of load().entries) {
    const key = `${Number(entry.chatId)}:${Number(entry.threadId) || 0}`;
    const prev = newest.get(key);
    if (!prev || entry.ts >= prev.ts) newest.set(key, entry);
  }
  const out = new Map();
  for (const [key, entry] of newest) out.set(key, entry.source);
  return out;
}

/** Сколько записей по каждому тегу. */
function counts() {
  const out = {};
  for (const entry of load().entries) out[entry.tag] = (out[entry.tag] || 0) + 1;
  return out;
}

function size() { return load().entries.length; }

/** Все записи индекса копией массива (один проход /find, без страниц). */
function entries() { return load().entries.slice(); }

module.exports = { CAP, SNIPPET, filePath, cleanText, extractTags, normalizeId, record, list, lastSource, lastSources, counts, size, entries, reset };
