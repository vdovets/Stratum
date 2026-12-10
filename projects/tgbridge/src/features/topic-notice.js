/**
 * @file src/features/topic-notice.js
 * @role Короткая строка в General о карточке, которая ждёт ответа в другой теме.
 * @exports postCardNotice, messageLink, generalBinding
 * @uses lib/telegram, features/bindings
 * @invariants Только при существующем General (threadId 0) и только для другой темы;
 *   ошибка доставки уведомления не влияет на саму карточку.
 *
 * Зачем: карточка вопроса/подтверждения живёт только в теме своей сессии. Если
 * человек смотрит другую тему, карточку можно не заметить (долг P2, 2026-12-10).
 * General уже есть у каждой группы с темами — туда уходит одна строка со ссылкой.
 */
'use strict';

const { tg } = require('../lib/telegram');
const bindingModel = require('./bindings');

/** Привязка General (threadId 0) в этом чате, если тема General заведена. */
function generalBinding(chatId) {
  return bindingModel.list().find((entry) => Number(entry.chatId) === Number(chatId)
    && !Number(entry.threadId) && entry.status !== 'archived') || null;
}

/**
 * Ссылка на сообщение в супергруппе: `https://t.me/c/<внутренний id>/<message_id>`.
 * Внутренний id — это chatId без префикса `-100`. Для прочих чатов ссылки нет.
 */
function messageLink(chatId, messageId) {
  const id = String(chatId);
  if (!messageId || !id.startsWith('-100')) return '';
  return `https://t.me/c/${id.slice(4)}/${messageId}`;
}

/**
 * Одна строка в General: «ждёт ответа в теме X» и кнопка на карточку.
 * @param {{chatId:number, threadId:number, title?:string, text:string, messageId?:number}} input
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
async function postCardNotice({ chatId, threadId, title, text, messageId }) {
  if (!chatId) return { ok: false, reason: 'no-chat' };
  // Карточка уже в General — уведомлять некуда.
  if (!Number(threadId)) return { ok: false, reason: 'same-topic' };
  if (!generalBinding(chatId)) return { ok: false, reason: 'no-general' };
  const link = messageLink(chatId, messageId);
  const sent = await tg('sendMessage', {
    chat_id: chatId,
    text: link ? `${text}\n\nОткрыть: ${link}` : text,
    reply_markup: link ? { inline_keyboard: [[{ text: 'Открыть карточку', url: link }]] } : undefined,
    disable_web_page_preview: true,
  });
  return sent && sent.ok ? { ok: true } : { ok: false, reason: (sent && sent.description) || 'send-failed' };
}

module.exports = { postCardNotice, messageLink, generalBinding };
