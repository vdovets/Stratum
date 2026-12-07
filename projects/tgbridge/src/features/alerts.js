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
const { GROUP_ID } = require('../config');

async function ensureAlertsTopic() {
  if (state.alertsThread) return state.alertsThread;
  if (!GROUP_ID) return null;
  const r = await tg('createForumTopic', { chat_id: GROUP_ID, name: 'Алерты' });
  if (r.ok) {
    state.alertsThread = r.result.message_thread_id;
    save();
    await tg('sendMessage', { chat_id: GROUP_ID, message_thread_id: state.alertsThread,
      text: 'Сюда падают алерты мониторинга.' });
    return state.alertsThread;
  }
  console.error('alerts topic:', r.description);
  return null;
}

async function postAlert(text) {
  const threadId = await ensureAlertsTopic();
  if (!threadId) return;
  await send(GROUP_ID, threadId, '🔔 ' + String(text).trim());
}

module.exports = { ensureAlertsTopic, postAlert };
