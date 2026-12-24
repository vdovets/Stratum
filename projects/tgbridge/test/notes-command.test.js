/**
 * @file test/notes-command.test.js
 * @role Заметки Telegram: /note <текст> и голосовое с подписью /note (хранилище и команда в меню).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.WORKDIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-notes-'));

const test = require('node:test');
const assert = require('node:assert/strict');
const notes = require('../src/features/notes');

test('заметки: пустой текст отклоняется, append/list/format работают, файл 600', () => {
  assert.equal(notes.appendNote({ text: '   ' }).ok, false);
  const res = notes.appendNote({ text: '  первая   заметка  ', chatId: 42, threadId: 7, source: 'telegram-text' });
  assert.equal(res.ok, true);
  assert.equal(res.note.text, 'первая заметка');
  notes.appendNote({ text: 'вторая' });
  const items = notes.listNotes(5);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, 'первая заметка');
  assert.equal(items[0].source, 'telegram-text');
  const out = notes.formatNotes(items);
  assert.match(out, /Последние заметки/);
  assert.match(out, /первая заметка/);
  const mode = fs.statSync(notes.filePath()).mode & 0o777;
  assert.equal(mode, 0o600);
  assert.match(fs.readFileSync(notes.filePath(), 'utf8'), /\n$/);
});

test('заметки: лимит длины и список последних N', () => {
  for (let i = 0; i < 7; i += 1) notes.appendNote({ text: 'n' + i });
  const last = notes.listNotes(5);
  assert.equal(last.length, 5);
  assert.equal(last[last.length - 1].text, 'n6');
  const long = notes.appendNote({ text: 'x'.repeat(5000) });
  assert.equal(long.note.text.length, notes.MAX);
});

test('меню команд содержит /note', () => {
  const { BOT_COMMANDS, helpText } = require('../src/ui');
  assert.ok(BOT_COMMANDS.some(([name]) => name === 'note'));
  assert.match(helpText(), /\/note/);
});
