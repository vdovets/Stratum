/**
 * @file src/features/topic-notice.js
 * @role Короткая строка в General о карточке, которая ждёт ответа в другой теме.
 * @exports postCardNotice, messageLink
 * @uses lib/telegram, features/topics-index
 * @invariants Только для темы с номером (threadId ≠ 0): в чате без тем карточка
 *   и так одна. Ошибка доставки строки не влияет на саму карточку.
 *
 * Зачем: карточка вопроса/подтверждения живёт только в теме своей сессии. Если
 * человек смотрит другую тему, карточку можно не заметить (долг P2, 2026-12-10).
 * General есть у каждой группы с темами — по правилам Telegram он существует,
 * пока включены темы, и привязка General для этого не нужна (её снимает `/unbind`).
 */
'use strict';

const { tg } = require('../lib/telegram');
const { topicUrl } = require('./topics-index');

/**
 * Ссылка на сообщение внутри темы: `t.me/c/<чат>/<тема>/<сообщение>`.
 * Такую же форму Telegram даёт при «копировать ссылку» на сообщение в теме.
 * Для General (threadId 0) — `t.me/c/<чат>/<сообщение>`; иначе `null`.
 */
function messageLink(chatId, threadId, messageId) {
  const base = topicUrl(chatId, threadId);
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
  const link = messageLink(chatId, threadId, messageId);
  const sent = await tg('sendMessage', {
    chat_id: chatId,
    text: link ? `${text}\n\nОткрыть: ${link}` : text,
    reply_markup: link ? { inline_keyboard: [[{ text: 'Открыть карточку', url: link }]] } : undefined,
    disable_web_page_preview: true,
  });
  return sent && sent.ok ? { ok: true } : { ok: false, reason: (sent && sent.description) || 'send-failed' };
}

module.exports = { postCardNotice, messageLink };
