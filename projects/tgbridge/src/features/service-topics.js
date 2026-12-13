/**
 * @file src/features/service-topics.js
 * @role Служебные темы (алерты, отчёты бэкапа, адресаты) — проверка живости и
 *       восстановление: если тему удалили в Telegram, бот создаёт её заново и
 *       запоминает новый id, чтобы алерты не пропадали молча.
 * @exports checkServiceTopics, serviceTopicItems
 * @uses —
 * @invariants Молча ничего не теряем: удалённая тема либо восстановлена, либо
 *             попала в `missing` с причиной. Ответ `TOPIC_NOT_MODIFIED` — это
 *             «жива», а не ошибка (Telegram так отвечает на смену имени на то же).
 */
'use strict';

const GONE = /TOPIC_ID_INVALID|message thread not found/i;
const SAME = /TOPIC_NOT_MODIFIED|not modified/i;

const CARDS = {
  alerts: '📌 Служебная тема «Алерт · мониторинг»\n\nСюда пишут: бот, ночной пульс хоста, сверка Plane, восстановление тем.\nПроверка: бот сам следит за темой и откроет её, если закроют.',
  backup: '📌 Служебная тема «Алерт · бэкап»\n\nСюда пишут: регламент бэкапа и ночной пульс.\nЧто идёт: статус restic, отчёт «Диск», сбои выкладки.',
};

/**
 * Список служебных тем из состояния и конфига.
 * @param {{state: object, aliases: Map<string, {chatId: string, threadId: number}>}} deps
 * @returns {Array<{key: string, name: string, threadId: number, keep: 'alerts'|'backup'|'alias'}>}
 */
function serviceTopicItems({ state, aliases }) {
  const items = [];
  const alertsThread = Number(state.alertsThread || 0);
  if (alertsThread) items.push({ key: 'alerts', name: 'Алерт · мониторинг', renameTo: 'Алерт · мониторинг', threadId: alertsThread, keep: 'alerts' });
  const backup = String(state.backupTopic || '');
  const backupThread = Number(backup.split(':')[1] || 0);
  if (backupThread) items.push({ key: 'backup', name: 'Алерт · бэкап', renameTo: 'Алерт · бэкап', threadId: backupThread, keep: 'backup' });
  for (const [key, value] of aliases || []) {
    if (!value || !value.threadId) continue;
    // Имени адресата в конфиге нет: ключ («inbox») — это не имя темы, а её роль.
    // Переименовывать по нему нельзя — тему называет человек (1.23.1).
    items.push({
      key: 'alias:' + key,
      name: 'адресат «' + key + '»',
      renameTo: null,
      threadId: Number(value.threadId),
      keep: 'alias',
    });
  }
  return items;
}

/**
 * Проверить служебные темы и восстановить удалённые.
 * @param {{chatId: string, items: Array<object>, tg: Function, state: object, save: Function, now?: () => number}} deps
 * @returns {Promise<{checked:number, alive:number, restored:Array<object>, missing:Array<object>}>}
 */
async function checkServiceTopics({ chatId, items, tg, state, save, now = () => Date.now() }) {
  const out = { checked: 0, alive: 0, restored: [], missing: [], rateLimited: false };
  for (const item of items) {
    out.checked += 1;
    const probe = item.renameTo
      ? await tg('editForumTopic', { chat_id: chatId, message_thread_id: item.threadId, name: item.renameTo })
      : await tg('reopenForumTopic', { chat_id: chatId, message_thread_id: item.threadId });
    // 429 — Telegram просит подождать: не долбим остальные темы, говорим причиной.
    if (probe && Number(probe.error_code) === 429) {
      out.missing.push({ ...item, reason: '429 Too Many Requests' });
      out.rateLimited = true;
      break;
    }
    const alive = Boolean(probe && probe.ok) || SAME.test(String((probe && probe.description) || ''));
    if (alive) {
      out.alive += 1;
      // Закрытая тема не удалена — Telegram её не отличит от живой, но алерты в
      // закрытой теме человек не видит. Служебная тема обязана быть открытой:
      // reopen для уже открытой — no-op.
      try {
        const reopened = await tg('reopenForumTopic', { chat_id: chatId, message_thread_id: item.threadId });
        if (reopened && reopened.ok === false && !SAME.test(String(reopened.description || ''))) {
          out.missing.push({ ...item, reason: 'не удалось открыть: ' + (reopened.description || reopened.error || 'нет ответа') });
        }
      } catch (e) {
        out.missing.push({ ...item, reason: 'открытие: ' + e.message });
      }
      continue;
    }
    if (!GONE.test(String((probe && probe.description) || ''))) {
      out.missing.push({ ...item, reason: (probe && (probe.description || probe.error)) || 'нет ответа' });
      continue;
    }
    // Адресат из конфига бот не восстанавливает: id живёт в bridge.env на хосте.
    // Создавать дубль нельзя — иначе каждые сутки новая тема и новый алерт.
    if (item.keep === 'alias') {
      out.missing.push({ ...item, reason: 'адресат задан конфигом на хосте — обновите TOPIC_ALIASES' });
      continue;
    }
    // Тему удалили: создаём заново и запоминаем id — иначе писать некуда.
    const created = await tg('createForumTopic', { chat_id: chatId, name: item.name });
    const freshId = created && created.ok && created.result ? Number(created.result.message_thread_id || 0) : 0;
    if (!freshId) {
      out.missing.push({ ...item, reason: 'не удалось создать заново' });
      continue;
    }
    if (item.keep === 'alerts') state.alertsThread = freshId;
    else if (item.keep === 'backup') state.backupTopic = chatId + ':' + freshId;
    else {
      // Адресат задан конфигом на хосте: id здесь запоминаем, но конфиг не трогаем.
      state.serviceTopicOverrides = { ...(state.serviceTopicOverrides || {}), [item.key]: freshId };
    }
    if (typeof save === 'function') save();
    // Карточка и её закреп переезжают вместе с темой: у новой темы иначе
    // ни описания, ни закрепа — а закреп это единственный способ увидеть
    // «что здесь», не читая код.
    const card = CARDS[item.keep];
    if (card) {
      const msg = await tg('sendMessage', { chat_id: chatId, message_thread_id: freshId, text: card, disable_notification: true });
      const cardId = msg && msg.ok && msg.result ? msg.result.message_id : 0;
      if (cardId) await tg('pinChatMessage', { chat_id: chatId, message_id: cardId, disable_notification: true });
    }
    state.serviceTopicsCheckedAt = now();
    out.restored.push({ ...item, threadId: freshId });
  }
  state.serviceTopicsCheckedAt = now();
  if (typeof save === 'function') save();
  return out;
}

module.exports = { checkServiceTopics, serviceTopicItems };
