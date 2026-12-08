/**
 * @file src/features/tag-audit.js
 * @role Аудит тегов (кто, когда, откуда): `data/tag-events.json`, cap 5000,
 *       атомарная запись. Записи о ручных изменениях и о наблюдённых авто-событиях.
 * @exports CAP, filePath, record, list, size, reset
 * @uses config
 * @invariants Аудит не бросает: сбой записи только логируется и не ломает команду.
 *             У события есть id и время; авто-события дедуплицируются по
 *             `sessionId:eventSeq:tag`, чтобы догон после реконнекта не раздувал файл.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { TAGS_DATA_DIR } = require('../config');

const CAP = 5000;
const DEDUPE = 2000;

let cache = null;
const recent = new Map();

function filePath() {
  return process.env.BRIDGE_TAG_EVENTS_FILE || path.join(TAGS_DATA_DIR, 'tag-events.json');
}

function load() {
  if (cache) return cache;
  try {
    const data = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
    if (data && data.version === 1 && Array.isArray(data.events)) {
      cache = { version: 1, events: data.events.filter((e) => e && e.id) };
    } else {
      cache = { version: 1, events: [] };
    }
  } catch {
    cache = { version: 1, events: [] };
  }
  return cache;
}

function save() {
  const model = cache || { version: 1, events: [] };
  const file = filePath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(model), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error('tag-audit: запись:', e.message);
  }
}

function reset() {
  cache = null;
  recent.clear();
}

let counter = 0;

function dedupeKeyOf(event) {
  if (event.action !== 'auto' || !event.eventSeq || !event.sessionId) return '';
  return `${event.sessionId}:${event.eventSeq}:${event.tag}`;
}

/**
 * Записать событие аудита.
 * @param {{action:'add'|'remove'|'auto'|'grant'|'revoke', tag?:string, target?:'topic'|'message',
 *          chatId?:number, threadId?:number, messageId?:number, sessionId?:string,
 *          eventSeq?:number, by?:string, source?:string, reason?:string, snippet?:string}} input
 * @returns {object|null} записанное событие; null — дубль авто-события
 */
function record(input = {}) {
  try {
    const action = String(input.action || '');
    if (!['add', 'remove', 'auto', 'grant', 'revoke'].includes(action)) return null;
    const event = {
      id: `${Date.now().toString(36)}-${(counter += 1).toString(36)}`,
      at: Date.now(),
      action,
      tag: String(input.tag || ''),
      target: input.target === 'message' ? 'message' : 'topic',
      chatId: Number(input.chatId) || 0,
      threadId: Number(input.threadId) || 0,
      messageId: Number(input.messageId) || 0,
      sessionId: String(input.sessionId || ''),
      eventSeq: Number(input.eventSeq) || 0,
      by: String(input.by || ''),
      source: String(input.source || 'tg'),
      reason: String(input.reason || ''),
      snippet: String(input.snippet || '').slice(0, 80),
    };
    const dedupe = dedupeKeyOf(event);
    if (dedupe) {
      if (recent.has(dedupe)) return null;
      recent.set(dedupe, Date.now());
      if (recent.size > DEDUPE) recent.delete(recent.keys().next().value);
    }
    const model = load();
    model.events.push(event);
    if (model.events.length > CAP) model.events.splice(0, model.events.length - CAP);
    save();
    return event;
  } catch (e) {
    console.error('tag-audit:', e.message);
    return null;
  }
}

/**
 * Аудит, новые сверху.
 * @param {{tag?:string, sessionId?:string, action?:string, limit?:number}} [query]
 * @returns {Array<object>}
 */
function list(query = {}) {
  const limit = Math.min(Math.max(Number(query.limit) || 200, 1), 200);
  let rows = load().events.slice().reverse();
  if (query.tag) rows = rows.filter((e) => e.tag === String(query.tag).replace(/^#/, ''));
  if (query.sessionId) rows = rows.filter((e) => e.sessionId === String(query.sessionId));
  if (query.action) rows = rows.filter((e) => e.action === String(query.action));
  return rows.slice(0, limit);
}

function size() { return load().events.length; }

module.exports = { CAP, filePath, record, list, size, reset };
