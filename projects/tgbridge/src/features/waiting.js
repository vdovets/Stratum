/**
 * @file src/features/waiting.js
 * @role Тема «Ждут ответа»: одна закреплённая сводка о карточках, которые ждут
 *       человека (подтверждения и вопросы) с кнопками «Открыть».
 * @exports waitingText, waitingTarget, createWaiting, defaultWaiting
 * @uses store, config, features/topics-index, features/bindings
 * @invariants Сводка — одна правленая сообщение; ошибка сети не ломает карточку;
 *             пусто → «Никто не ждёт ответа»; источник правды — живые карточки.
 */
'use strict';
const { state, save } = require('../store');
const config = require('../config');
const bindingModel = require('./bindings');
const topicsIndex = require('./topics-index');

function titleOf(entry, byKey) {
  if (entry.title) return entry.title;
  const b = byKey.get(`${Number(entry.chatId)}:${Number(entry.threadId) || 0}`);
  return (b && (b.title || b.topicName)) || 'сессия';
}

function linkOf(entry) {
  if (!entry.chatId || !entry.messageId) return '';
  const base = topicsIndex.topicUrl(entry.chatId, entry.threadId);
  return base ? `${base}/${entry.messageId}` : '';
}

/** Чистый текст сводки; тесты без Telegram. */
function waitingText({ approvals = [], questions = [], byKey = new Map() } = {}) {
  const total = approvals.length + questions.length;
  const lines = ['⏳ Ждут ответа: ' + total];
  if (!total) { lines.push('Никто не ждёт ответа.'); return lines.join('\n'); }
  if (approvals.length) {
    lines.push('', `Подтверждения (${approvals.length}):`);
    for (const a of approvals) {
      lines.push(`• ${titleOf(a, byKey)} — ${a.toolName || 'действие'}${a.reason ? ': ' + String(a.reason).slice(0, 80) : ''}`);
    }
  }
  if (questions.length) {
    lines.push('', `Вопросы (${questions.length}):`);
    for (const q of questions) {
      lines.push(`• ${titleOf(q, byKey)} — шаг ${q.step} из ${q.steps}`);
    }
  }
  return lines.join('\n');
}

/** Куда пишем сводку: alias inbox (7877) из TOPIC_ALIASES. */
function waitingTarget() {
  const aliases = config.TOPIC_ALIASES;
  const value = aliases instanceof Map ? aliases.get('inbox') : (aliases && aliases.inbox);
  if (!value || !value.threadId) return null;
  const chatId = Number(value.chatId) || Number(config.GROUP_ID) || 0;
  return chatId ? { chatId, threadId: Number(value.threadId) } : null;
}

function createWaiting(options = {}) {
  const store = options.store || { state, save };
  const tgImpl = options.tg || ((method, payload) => require('../lib/telegram').tg(method, payload));
  const targetOf = options.target || waitingTarget;
  const collect = options.collect || (() => {
    const a = (require('./approvals').pendingList || (() => []))();
    const q = (require('./questions').openQuestions || (() => []))();
    return {
      approvals: a,
      questions: q,
      byKey: new Map(bindingModel.list().map((b) => [`${Number(b.chatId)}:${Number(b.threadId) || 0}`, b])),
    };
  });
  const log = options.log || console;

  async function refresh() {
    const target = targetOf();
    if (!target || !target.chatId || !target.threadId) return { ok: false, skipped: true };
    const data = collect();
    const text = waitingText(data);
    const buttons = [];
    for (const item of [...data.approvals, ...data.questions]) {
      const url = linkOf(item);
      if (url && buttons.length < 8) buttons.push([{ text: 'Открыть: ' + String(titleOf(item, data.byKey) || '').slice(0, 40), url }]);
    }
    const reply_markup = buttons.length ? { inline_keyboard: buttons } : undefined;
    const rec = store.state.waiting;
    if (rec && rec.chatId === target.chatId && rec.threadId === target.threadId && rec.messageId) {
      const res = await tgImpl('editMessageText', {
        chat_id: target.chatId, message_id: rec.messageId, text,
        ...(reply_markup ? { reply_markup } : { reply_markup: { inline_keyboard: [] } }),
        disable_web_page_preview: true,
      });
      if (res && res.ok) return { ok: true, edited: true };
      if (!/message is not modified/i.test(String((res && res.description) || ''))) {
        log.error('waiting: правка не удалась:', res && res.description);
        if (!/message to edit not found|MESSAGE_ID_INVALID/i.test(String((res && res.description) || ''))) return { ok: false };
      } else return { ok: true, edited: false };
    }
    const sent = await tgImpl('sendMessage', {
      chat_id: target.chatId, message_thread_id: target.threadId, text,
      ...(reply_markup ? { reply_markup } : {}), disable_web_page_preview: true,
    });
    if (!sent || !sent.ok || !sent.result) {
      log.error('waiting: отправка не удалась:', sent && sent.description);
      return { ok: false };
    }
    const messageId = sent.result.message_id;
    store.state.waiting = { chatId: target.chatId, threadId: target.threadId, messageId };
    if (store.save) store.save();
    try { await tgImpl('pinChatMessage', { chat_id: target.chatId, message_id: messageId, disable_notification: true }); } catch {}
    return { ok: true, created: true, messageId };
  }

  return { refresh };
}

const defaultWaiting = createWaiting();
module.exports = { waitingText, waitingTarget, createWaiting, defaultWaiting };
