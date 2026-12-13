/**
 * @file src/features/alerts.js
 * @role Тема «Алерты»: найти или создать, отправить туда строку. Запасной канал
 *       для всего, что не привязано к теме сессии.
 * @exports ensureAlertsTopic, postAlert
 * @uses telegram, store, config
 * @invariants Отдельный модуль, а не часть approvals: уведомления шлют сюда,
 *             approvals — подтверждения; общий require без цикла.
 */
const { tg, send } = require('../lib/telegram');
const { state, save } = require('../store');
const config = require('../config');
// GROUP_ID читается в момент вызова: тесты меняют его без перезагрузки модулей.
const groupId = () => config.GROUP_ID;

async function ensureAlertsTopic() {
  if (state.alertsThread) return state.alertsThread;
  if (!groupId()) return null;
  const r = await tg('createForumTopic', { chat_id: groupId(), name: 'Алерты' });
  if (r.ok) {
    state.alertsThread = r.result.message_thread_id;
    save();
    await tg('sendMessage', { chat_id: groupId(), message_thread_id: state.alertsThread,
      text: 'Сюда падают алерты мониторинга.' });
    return state.alertsThread;
  }
  console.error('alerts topic:', r.description);
  return null;
}

/**
 * Отправить строку в тему «Алерты» и вернуть результат доставки.
 * Раньше возврата не было и отказ терялся молча: счётчики шины считали
 * доставленным даже когда Telegram ответил 429 или ошибкой (долг этапа 4).
 * Повтор 429 — общий слой `deliverWithRetry` (он ждёт столько, сколько просит Telegram).
 * @param {string} text
 * @returns {Promise<{ok:boolean, error?:string, fallback?:boolean}>}
 */
async function postAlert(text) {
  const threadId = await ensureAlertsTopic();
  if (!threadId) return { ok: false, error: 'тема «Алерты» недоступна' };
  const { deliverWithRetry } = require('../lib/deliver');
  const result = await deliverWithRetry({
    send, chatId: groupId(), threadId, text: '🔔 ' + String(text).trim(), label: 'alert',
  });
  if (result && result.ok === false) {
    return { ok: false, error: result.error || result.description || 'send failed' };
  }
  return { ok: true };
}

module.exports = { ensureAlertsTopic, postAlert };
