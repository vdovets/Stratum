/**
 * @file src/lib/media.js
 * @role Медиа: фото и документы из Telegram в inbox, голосовое в текст через локальный whisper.
 * @exports downloadPhoto, downloadDocument, documentRejection, safeName, transcribeVoice
 * @uses config, telegram
 * @invariants Файлы кладутся только в /workspace/inbox; тип и размер проверяются до скачивания;
 *             имя файла санитизируется; STT не обязателен для работы бота.
 */
const fs = require('fs');
const path = require('path');
const { TOKEN, STT_URL, WORKDIR } = require('../config');
const { tg } = require('./telegram');

// Bot API отдаёт ботам файлы не больше 20 МБ — проверяем это до скачивания.
const MAX_DOC_SIZE = 20 * 1024 * 1024;
// Исполняемые и потенциально опасные расширения не принимаем.
const DENIED_EXT = new Set(['exe', 'dll', 'msi', 'scr', 'bat', 'cmd', 'com', 'ps1', 'vbs', 'jar', 'apk', 'sh', 'run']);
const MAX_NAME = 80;

/** Почему документ не принимаем (null — можно). Проверки до скачивания, без сети. */
function documentRejection(doc) {
  if (!doc || !doc.file_id) return 'нет файла';
  const size = Number(doc.file_size) || 0;
  if (!size) return 'пустой файл';
  if (size > MAX_DOC_SIZE) return `файл больше ${MAX_DOC_SIZE / 1024 / 1024} МБ — Telegram не отдаёт такие ботам`;
  const ext = String(doc.file_name || '').toLowerCase().split('.').pop();
  if (DENIED_EXT.has(ext)) return `исполняемые файлы (.${ext}) не принимаю`;
  return null;
}

/** Безопасное имя файла: без путей, ограниченная длина, расширение сохраняется. */
function safeName(name, fallback = 'document') {
  const base = String(name || '').replace(/\\/g, '/').split('/').pop()
    .replace(/[^\p{L}\p{N}._\-() ]+/gu, '_').replace(/^\.+/, '').trim();
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot).slice(0, 12) : '';
  const stem = (dot > 0 ? base.slice(0, dot) : base).slice(0, MAX_NAME - ext.length);
  return (stem || fallback) + ext;
}

/** Скачать файл Telegram в inbox и вернуть путь в рабочем пространстве. */
async function saveTelegramFile(fileId, name, prefix = 'file') {
  const info = await tg('getFile', { file_id: fileId });
  if (!info.ok || !info.result || !info.result.file_path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const inbox = path.join(WORKDIR, 'inbox');
  fs.mkdirSync(inbox, { recursive: true });
  const out = `${Date.now()}-${prefix}-${safeName(name || path.basename(info.result.file_path), 'file')}`;
  fs.writeFileSync(path.join(inbox, out), buf);
  return path.join(inbox, out);
}

/** Документ из Telegram: проверка типа/размера до скачивания, затем inbox. */
async function downloadDocument(doc) {
  const why = documentRejection(doc);
  if (why) return { ok: false, error: why };
  const saved = await saveTelegramFile(doc.file_id, doc.file_name, 'doc');
  if (!saved) return { ok: false, error: 'не смог скачать файл из Telegram' };
  return { ok: true, path: saved };
}


async function downloadPhoto(fileId, chatId, threadId) {
  const info = await tg('getFile', { file_id: fileId });
  if (!info.ok) return null;
  const url = `https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const inbox = path.join(WORKDIR, 'inbox');
  fs.mkdirSync(inbox, { recursive: true });
  const name = `${Date.now()}-${path.basename(info.result.file_path)}`;
  const abs = path.join(inbox, name);
  fs.writeFileSync(abs, buf);
  return `/workspace/inbox/${name}`;
}

async function transcribeVoice(fileId) {
  const info = await tg('getFile', { file_id: fileId });
  if (!info.ok || !info.result || !info.result.file_path) throw new Error('не смог получить файл из Telegram');
  const url = `https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('не смог скачать голосовое: HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const form = new FormData();
  form.append('audio_file', new Blob([buf], { type: 'audio/ogg' }), 'voice.ogg');
  const r = await fetch(`${STT_URL}/asr?language=ru&output=json`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error('STT недоступен: HTTP ' + r.status);
  const j = await r.json();
  return String(j.text || '').trim();
}

module.exports = { downloadPhoto, downloadDocument, documentRejection, safeName, transcribeVoice };
