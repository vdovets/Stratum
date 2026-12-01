/**
 * @file src/lib/telegram.js
 * @role Telegram Bot API: вызов метода, разметка, отправка с разбивкой, вложения.
 * @exports tg, keyboard, sendWith, send, dropDeadBinding, sendFile
 * @uses config, store, text
 * @invariants sendWith не бросает; мёртвая тема снимает привязку.
 */
const fs = require('fs');
const path = require('path');
const { TOKEN, API, MINIAPP } = require('../config');
const { state, save } = require('../store');
const { chunks, mdToHtml } = require('./text');


async function tg(method, payload) {
  try {
    const res = await fetch(`${API}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({ ok: false, description: 'bad json' }));
    if (!data.ok) console.error(method, 'failed:', data.description);
    return data;
  } catch (e) { console.error(method, 'error:', e.message); return { ok: false }; }
}

function keyboard(chatId) {
  // web_app допустим только в личке; в группах используем обычную ссылку.
  const isGroup = String(chatId).startsWith('-');
  const mini = isGroup
    ? { text: '🖥 Mini app', url: MINIAPP }
    : { text: '🖥 Mini app', web_app: { url: MINIAPP } };
  return { inline_keyboard: [
    [{ text: '📊 Статус', callback_data: 'status' }, { text: '📜 Логи', callback_data: 'logs' }],
    [mini, { text: '⏹ Стоп', callback_data: 'stop' }],
  ] };
}

async function sendWith(chatId, threadId, text, replyMarkup) {
  const parts = chunks(text);
  for (let i = 0; i < parts.length; i++) {
    const base = {
      chat_id: chatId, message_thread_id: threadId || undefined,
      disable_web_page_preview: true,
      reply_markup: i === parts.length - 1 ? replyMarkup : undefined,
    };
    const rich = await tg('sendMessage', { ...base, text: mdToHtml(parts[i]), parse_mode: 'HTML' });
    const dead = (r) => r && r.ok === false && /TOPIC_ID_INVALID|message thread not found/i.test(String(r.description || ''));
    if (dead(rich)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true }; }
    if (!rich.ok) {
      const plain = await tg('sendMessage', { ...base, text: parts[i] });
      if (dead(plain)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true }; }
    }
  }
  return { ok: true };
}

async function dropDeadBinding(chatId, threadId) {
  const key = `${chatId}:${threadId || 0}`;
  if (!state.threads || !state.threads[key] || !threadId) return;
  delete state.threads[key];
  save();
  console.error('topic gone, binding removed:', key);
  try {
    await send(chatId, 0, `⚠️ Тема была удалена в Telegram — привязка снята. Откройте новую тему или привяжите существующую через /open.`, false);
  } catch {}
}

async function send(chatId, threadId, text, withKeyboard) {
  return sendWith(chatId, threadId, text, withKeyboard ? keyboard(chatId) : undefined);
}

async function sendFile(chatId, threadId, absPath) {
  try {
    const buf = fs.readFileSync(absPath);
    const form = new FormData();
    form.append('chat_id', String(chatId));
    if (threadId) form.append('message_thread_id', String(threadId));
    form.append('document', new Blob([buf]), path.basename(absPath));
    const res = await fetch(`${API}/sendDocument`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.ok) console.error('sendDocument:', data.description);
  } catch (e) { console.error('sendFile:', e.message); }
}

module.exports = { tg, keyboard, sendWith, send, dropDeadBinding, sendFile };
