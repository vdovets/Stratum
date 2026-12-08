/**
 * @file src/lib/telegram.js
 * @role Telegram Bot API: вызов метода, разметка, отправка с разбивкой, вложения, закрытие/открытие темы, снятие мёртвой привязки.
 * @exports tg, keyboard, sendWith, send, dropDeadBinding, sendFile, closeForumTopic, reopenForumTopic,
 *          topicActionResult
 * @uses config, store, text, deliver, bindings, watchers
 * @invariants sendWith не бросает, но возвращает ok=false при недоставке; мёртвая тема или чат снимают привязку;
 *             429 повторяется по retry_after (кроме пути, где внешний слой уже ждёт).
 */
const fs = require('fs');
const path = require('path');
const { TOKEN, API, MINIAPP, REPO_WEB, WORKDIR } = require('../config');
const { chunks, mdToHtml, repoFileLinks, fileButtons } = require('./text');
const { retryCall } = require('./deliver');


/**
 * Вызов метода Bot API.
 *
 * @param {string} method
 * @param {object} [payload]
 * @param {{quietTransport?: boolean, retry?: boolean, delay?: Function, maxRetries?: number,
 *          maxWaitMs?: number}} [options] quietTransport — не писать строку на транспортный сбой:
 *   вызывающий (поллер) сообщает о нём сам, с приглушением; retry: false — не повторять 429
 *   (внешний слой уже ждёт); delay/maxRetries/maxWaitMs — для тестов и тонкой настройки.
 */
async function tg(method, payload, options = {}) {
  const data = await retryCall({
    label: method,
    delay: options.delay,
    maxRetries: options.retry === false ? 0 : options.maxRetries,
    maxWaitMs: options.maxWaitMs,
    request: () => requestOnce(method, payload, options),
  });
  // Строка об отказе — один раз, после исчерпания повторов: 429 в ожидании уже сказал о себе.
  if (data && data.ok === false && !data.transport
    && !/TOPIC_NOT_MODIFIED/.test(String(data.description || ''))) {
    console.error(method, 'failed:', data.description);
  }
  return data;
}

/** Одна попытка вызова Bot API: сеть не бросает наружу. */
async function requestOnce(method, payload, options = {}) {
  try {
    const res = await fetch(`${API}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload || {}),
    });
    return await res.json().catch(() => ({ ok: false, description: 'bad json' }));
  } catch (e) {
    if (!options.quietTransport) console.error(method, 'error:', e.message);
    // transport: true — сеть не ответила вовсе, это не ответ Telegram (B12 и /health).
    return { ok: false, error: e.message, transport: true };
  }
}

/**
 * Привести ответ closeForumTopic/reopenForumTopic к одному виду.
 * TOPIC_NOT_MODIFIED — успех: состояние темы уже такое, как просили.
 * @returns {{ok:boolean, notModified:boolean, description?:string}}
 */
function topicActionResult(result) {
  const description = String((result && result.description) || '');
  const notModified = Boolean(result && result.ok === false) && /TOPIC_NOT_MODIFIED|not modified/i.test(description);
  return { ...(result || {}), ok: Boolean(result && result.ok) || notModified, notModified };
}

/** Закрыть тему: обратимо одним вызовом, сессию и историю не трогает. */
async function closeForumTopic(chatId, threadId) {
  return topicActionResult(await tg('closeForumTopic', { chat_id: chatId, message_thread_id: threadId }));
}

/** Открыть тему обратно. */
async function reopenForumTopic(chatId, threadId) {
  return topicActionResult(await tg('reopenForumTopic', { chat_id: chatId, message_thread_id: threadId }));
}

function keyboard(chatId, sessionId) {
  // web_app допустим только в личке; в группах используем обычную ссылку.
  const isGroup = String(chatId).startsWith('-');
  const mini = isGroup
    ? { text: '🖥 Mini app', url: MINIAPP }
    : { text: '🖥 Mini app', web_app: { url: MINIAPP } };
  const rows = [
    [{ text: '📊 Статус', callback_data: 'status' }, { text: '📜 Логи', callback_data: 'logs' }],
    [mini, { text: '⏹ Стоп', callback_data: 'stop' }],
  ];
  // Та же сессия в вебе: кнопка-ссылка, чтобы открыть разговор в один клик.
  if (sessionId) {
    rows.push([{
      text: '🔗 Открыть в вебе',
      url: MINIAPP + (MINIAPP.includes('?') ? '&' : '?') + 'session=' + encodeURIComponent(sessionId),
    }]);
  }
  return { inline_keyboard: rows };
}

// Тема удалена, чат удалён или бот выгнан — привязка больше не имеет смысла.
// General (threadId=0) — тоже валидная тема, поэтому проверка не зависит от threadId (B8).
function deadReply(reply) {
  if (!reply || reply.ok !== false) return false;
  return /TOPIC_ID_INVALID|message thread not found|chat not found|PEER_ID_INVALID|bot was kicked|bot is not a member|group chat was upgraded/i
    .test(String(reply.description || ''));
}

// Добавить к разметке кнопки «скачать» для файлов, на которые ссылается ответ.
function withFileButtons(markup, files) {
  const rows = fileButtons(files);
  // null — не «пустая клавиатура»: JSON.stringify оставляет "reply_markup":null,
  // и Telegram отвечает «Bad Request: object expected as reply markup» — сообщение
  // не доходит вовсе (тишина на /find без кнопок). Пустое значение — undefined.
  if (!rows.length) return markup == null ? undefined : markup;
  if (!markup) return { inline_keyboard: rows };
  if (Array.isArray(markup.inline_keyboard)) {
    return { ...markup, inline_keyboard: [...markup.inline_keyboard, ...rows] };
  }
  return markup;
}

async function sendWith(chatId, threadId, text, replyMarkup, options = {}) {
  const parts = chunks(text);
  // retry: false — внешний слой (deliverWithRetry) уже ждёт по 429; delay — для тестов.
  const tgOptions = {
    retry: options.retry === false ? false : undefined,
    delay: options.delay,
    maxRetries: options.maxRetries,
    maxWaitMs: options.maxWaitMs,
  };
  let failed = '';
  for (let i = 0; i < parts.length; i++) {
    const base = {
      chat_id: chatId, message_thread_id: threadId || undefined,
      disable_web_page_preview: true,
      reply_markup: withFileButtons(i === parts.length - 1 ? replyMarkup : undefined, repoFileLinks(parts[i])),
    };
    const rich = await tg('sendMessage', { ...base, text: mdToHtml(parts[i], { repo: REPO_WEB }), parse_mode: 'HTML' }, tgOptions);
    if (deadReply(rich)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true, error: rich.description }; }
    if (rich.ok) continue;
    failed = rich.description || 'sendMessage failed';
    const plain = await tg('sendMessage', { ...base, text: parts[i] }, tgOptions);
    if (deadReply(plain)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true, error: plain.description }; }
    if (!plain.ok) failed = plain.description || failed;
    else failed = '';
  }
  return failed ? { ok: false, error: failed } : { ok: true };
}

// Снять привязку с удалённой темы (включая General) и остановить watcher, если целей не осталось (B4).
async function dropDeadBinding(chatId, threadId) {
  const { getByKey, unbind } = require('../features/bindings');
  const key = `${chatId}:${Number(threadId) || 0}`;
  if (!getByKey(key)) return;
  unbind(chatId, threadId);
  try { require('../features/watchers').sync(); } catch (e) { console.error('dropDeadBinding sync:', e.message); }
  console.error('topic gone, binding removed:', key);
  if (threadId) {
    try {
      await send(chatId, 0, '⚠️ Тема была удалена в Telegram — привязка снята. Откройте новую тему или привяжите существующую через /open.', false);
    } catch {}
  }
}

async function send(chatId, threadId, text, withKeyboard, options = {}) {
  return sendWith(chatId, threadId, text, withKeyboard ? keyboard(chatId) : undefined, options);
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
    if (!data.ok) { console.error('sendDocument:', data.description); return false; }
    return true;
  } catch (e) { console.error('sendFile:', e.message); return false; }
}

/**
 * Отправить изображение из веб-сессии в тему: байты пришли base64 из
 * `session/attachment`. Фото — sendPhoto, крупное — документом, чтобы не терять.
 * @param {number} chatId
 * @param {number} threadId
 * @param {string} base64
 * @param {string} mediaType
 * @param {string} [name]
 * @returns {Promise<boolean>}
 */
async function sendImageBase64(chatId, threadId, base64, mediaType, name = 'image') {
  try {
    const buf = Buffer.from(String(base64), 'base64');
    if (!buf.length) return false;
    const large = buf.length > 9 * 1024 * 1024;
    const form = new FormData();
    form.append('chat_id', String(chatId));
    if (threadId) form.append('message_thread_id', String(threadId));
    form.append(large ? 'document' : 'photo', new Blob([buf], { type: mediaType || 'image/jpeg' }), name);
    const res = await fetch(`${API}/${large ? 'sendDocument' : 'sendPhoto'}`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.ok) { console.error(large ? 'sendDocument:' : 'sendPhoto:', data.description); return false; }
    return true;
  } catch (e) { console.error('sendImageBase64:', e.message); return false; }
}
// Отправить файл из /workspace по относительному пути. Возвращает текст ошибки или null.
async function openFile(chatId, threadId, rel) {
  const clean = String(rel || '').replace(/^\/+/, '').trim();
  if (!clean) return 'Укажи путь относительно /workspace.';
  const abs = path.resolve(WORKDIR, clean);
  if (!abs.startsWith(WORKDIR + path.sep)) return 'Путь вне рабочей папки — нельзя.';
  let st;
  try { st = fs.statSync(abs); } catch { return 'Файл не найден.'; }
  if (!st.isFile()) return 'Это не файл.';
  if (st.size > 45 * 1024 * 1024) return 'Файл слишком большой (лимит Telegram 50 МБ).';
  const ok = await sendFile(chatId, threadId, abs);
  return ok ? null : 'Не смог отправить файл.';
}

module.exports = {
  tg, keyboard, sendWith, send, dropDeadBinding, sendFile, sendImageBase64, openFile,
  closeForumTopic, reopenForumTopic, topicActionResult,
};
