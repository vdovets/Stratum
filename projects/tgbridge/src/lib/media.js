/**
 * @file src/lib/media.js
 * @role Медиа: фото из Telegram в inbox и голосовое в текст через локальный whisper.
 * @exports downloadPhoto, transcribeVoice
 * @uses config, telegram
 * @invariants Файлы кладутся только в /workspace/inbox; STT не обязателен для работы бота.
 */
const fs = require('fs');
const path = require('path');
const { TOKEN, STT_URL, WORKDIR } = require('../config');
const { tg } = require('./telegram');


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

module.exports = { downloadPhoto, transcribeVoice };
