/**
 * @file src/features/notes.js
 * @role Заметки из Telegram: явная команда /note и голосовое с подписью /note.
 * @exports filePath, appendNote, listNotes, formatNotes, MAX
 * @uses config
 * @invariants Пишет только по явной команде/подтверждению владельца; файл 600; текст обрезается до 4000.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WORKDIR } = require('../config');

const MAX = 4000;

function filePath() {
  return path.join(WORKDIR, 'var', 'spiral', 'telegram-notes.jsonl');
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
}

function appendNote({ text, chatId, threadId, source } = {}) {
  const t = clean(text);
  if (!t) return { ok: false, error: 'пустой текст' };
  try {
    const f = filePath();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const row = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      text: t,
      source: String(source || 'telegram'),
      chatId: Number(chatId) || 0,
      threadId: Number(threadId) || 0,
    };
    fs.appendFileSync(f, JSON.stringify(row) + '\n', { mode: 0o600 });
    try { fs.chmodSync(f, 0o600); } catch {}
    return { ok: true, id: row.id, note: row };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function listNotes(limit = 5) {
  try {
    const f = filePath();
    if (!fs.existsSync(f)) return [];
    const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-Math.max(1, Number(limit) || 5));
    return lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

function formatNotes(items) {
  if (!items.length) return '📝 Заметок ещё нет. /note <текст> или голосовое с подписью /note.';
  return ['📝 Последние заметки:']
    .concat(items.map((n, i) => `${i + 1}. ${new Date(n.createdAt).toLocaleString('ru-RU')} — ${n.text}`))
    .join('\n');
}

module.exports = { filePath, appendNote, listNotes, formatNotes, MAX };
