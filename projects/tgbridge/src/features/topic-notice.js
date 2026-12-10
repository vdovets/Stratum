/**
 * @file src/features/topic-notice.js
 * @role Короткая строка в General о карточке, которая ждёт ответа в другой теме.
 * @exports postCardNotice, messageLink, generalBinding
 * @uses lib/telegram, features/bindings, features/topics-index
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
const { topicUrl } = require('./topics-index');

/**
 * Привязка General (threadId 0) в этом чате, если тема General заведена.
 * Статус не важен: тема живёт в Telegram, пока её не удалили руками.
 */
function generalBinding(chatId) {
  return bindingModel.get(chatId, 0);
}

/**
 * Ссылка на сообщение: база темы General (та же `t.me/c`, что у `/topics`)
 * плюс id сообщения — в супергруппе id сообщений сквозные по чату.
 */
function messageLink(chatId, messageId) {
  const base = topicUrl(chatId, 0);
  return base && messageId ? `${base}/${Number(messageId)}` : '';
}

/**
 * Одна строка в General: «ждёт ответа в теме X» и кнопка на карточку.
 * @param {{chatId:number, threadId:number, text:string, messageId?:number}} input
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
async function postCardNotice({ chatId, threadId, text, messageId }) {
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
