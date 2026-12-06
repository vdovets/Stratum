/**
 * @file test/attachments.test.js
 * @role Проверка вложений: документы из Telegram, проверка типа и размера до скачивания,
 *       безопасные имена, путь в inbox и проводка в задачу. Сеть подменена.
 * @uses src/lib/media, src/handlers, src/tasks
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-attach-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.WORKDIR = dir;

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
global.fetch = async (url) => {
  const u = String(url);
  calls.push(u);
  if (u.includes('/getFile')) {
    return { ok: true, json: async () => ({ ok: true, result: { file_path: 'documents/file_9.pdf' } }), text: async () => '' };
  }
  if (u.includes('/file/bot')) {
    return { ok: true, arrayBuffer: async () => Buffer.from('%PDF-1.4 test') };
  }
  return {
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 1, message_thread_id: 1 } }),
    text: async () => '',
  };
};

const { ALLOWED } = require('../src/config');
ALLOWED.push('42');
const media = require('../src/lib/media');
const tasks = require('../src/tasks');
const queue = require('../src/features/queue');
const { handleMessage } = require('../src/handlers');

beforeEach(() => {
  calls.length = 0;
  tasks.setTurnRunner(null);
  queue.endTurn('42:0');
});

async function waitFor(check, ms = 2000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('waitFor: не дождались');
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('документы: тип и размер проверяются до скачивания', () => {
  assert.equal(media.documentRejection({ file_id: 'f', file_name: 'отчёт.pdf', file_size: 1024 }), null);
  assert.match(media.documentRejection({ file_id: 'f', file_name: 'setup.exe', file_size: 10 }), /исполняемые/);
  assert.match(media.documentRejection({ file_id: 'f', file_name: 'big.zip', file_size: 25 * 1024 * 1024 }), /больше 20 МБ/);
  assert.match(media.documentRejection({ file_id: 'f', file_name: 'empty.txt', file_size: 0 }), /пустой/);
  assert.match(media.documentRejection({ file_name: 'no.pdf', file_size: 10 }), /нет файла/);
});

test('документы: имя файла санитизируется, юникод сохраняется', () => {
  assert.equal(media.safeName('../../etc/passwd'), 'passwd');
  assert.equal(media.safeName('Отчёт за ноябрь.pdf'), 'Отчёт за ноябрь.pdf');
  assert.equal(media.safeName('a b (1).tar.gz'), 'a b (1).tar.gz');
  assert.ok(media.safeName('x'.repeat(200) + '.pdf').length <= 80);
});

test('документы: скачивание кладёт файл в inbox и возвращает путь', async () => {
  const res = await media.downloadDocument({ file_id: 'f1', file_name: 'отчёт.pdf', file_size: 1024 });
  assert.equal(res.ok, true);
  assert.ok(res.path.startsWith(path.join(dir, 'inbox')), res.path);
  assert.ok(fs.existsSync(res.path));
  assert.equal(fs.readFileSync(res.path, 'utf8'), '%PDF-1.4 test');
  assert.ok(calls.some((u) => u.includes('/getFile')));
});

test('документы: опасный тип не скачивается', async () => {
  const before = calls.length;
  const res = await media.downloadDocument({ file_id: 'f2', file_name: 'setup.exe', file_size: 1024 });
  assert.equal(res.ok, false);
  assert.match(res.error, /исполняемые/);
  assert.equal(calls.length, before, 'сеть не трогаем, если тип не принят');
});

test('документы: сообщение с документом уходит в задачу с путём к файлу', async () => {
  const prompts = [];
  tasks.setTurnRunner(async ({ text }) => { prompts.push(text); return { text: 'принял' }; });

  await handleMessage({
    chat: { id: 42 }, from: { id: 42 },
    document: { file_id: 'f3', file_name: 'план.pdf', file_size: 2048 },
    caption: 'посмотри план',
  });
  await waitFor(() => prompts.length === 1 && !queue.busy('42:0'));

  assert.match(prompts[0], /посмотри план/);
  // Ссылка на файл в рабочем пространстве: в вебе она кликабельная, путь понятен агенту.
  assert.match(prompts[0], /\[📎 план\.pdf\]\(inbox\/.*-doc-план\.pdf\)/);
});

test('документы: чужой не получает доступа к файлу', async () => {
  await handleMessage({
    chat: { id: 42 }, from: { id: 777 },
    document: { file_id: 'f4', file_name: 'x.pdf', file_size: 10 },
  });
  assert.equal(calls.filter((u) => u.includes('/getFile')).length, 0);
  assert.ok(calls.some((u) => u.includes('/sendMessage')));
});
