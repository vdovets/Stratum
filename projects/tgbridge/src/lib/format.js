/**
 * @file src/lib/format.js
 * @role Общие форматы: дата-время «07.12 14:32» по МСК и ссылка на сообщение
 *       индекса тегов. Один источник вместо копий в пяти файлах (долг P3).
 * @exports stamp, messageUrl
 * @uses —
 * @invariants Пустой/нечисловой ts → ''; ссылка только для числового messageId.
 */
'use strict';

/**
 * Дата и время сообщения/события: «07.12 14:32» (МСК, без запятой).
 * @param {number|string} ts миллисекунды или Date-совместимое
 * @returns {string}
 */
function stamp(ts) {
  const n = Number(ts) || 0;
  const date = new Date(n);
  if (!n || !Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  }).replace(',', '');
}

/**
 * Ссылка на сообщение индекса тегов: числовой id открывается в Telegram,
 * строковый веб-id (`legacy-message:…`) ссылки не имеет.
 * @param {{chatId?:number|string, threadId?:number|string, messageId?:number|string}} entry
 * @returns {string}
 */
function messageUrl(entry) {
  if (!entry || !/^\d+$/.test(String(entry.messageId || ''))) return '';
  try {
    const topicsIndex = require('../features/topics-index');
    const base = topicsIndex.topicUrl(entry.chatId, entry.threadId);
    return base ? `${base}/${entry.messageId}` : '';
  } catch { return ''; }
}

module.exports = { stamp, messageUrl };
