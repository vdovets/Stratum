/**
 * @file src/features/reminders.js
 * @role Напоминания: постановка, список, доставка по таймеру.
 * @exports addReminder, listReminders, startReminderLoop
 * @uses store, telegram, time
 * @invariants Напоминание снимается из состояния до отправки — повтор не задвоится.
 */
const { state, save } = require('../store');
const { send } = require('../lib/telegram');
const { parseWhen } = require('../lib/time');


function addReminder(chatId, threadId, spec, text) {
  const at = parseWhen(spec);
  if (!at) return { error: 'Не понял время. Форматы: 10m, 2h, 1d, 18:30, 2026-12-01 09:00' };
  state.reminders = state.reminders || [];
  const id = Math.random().toString(36).slice(2, 6);
  state.reminders.push({ id, chatId, threadId: threadId || 0, at, text: text.slice(0, 300) });
  save();
  const when = new Date(at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return { text: `⏰ Напомню ${when} (id ${id})` };
}

function listReminders(chatId) {
  const all = (state.reminders || []).filter((r) => String(r.chatId) === String(chatId));
  if (!all.length) return 'Напоминаний нет.';
  return ['⏰ Напоминания:', ...all.sort((a, b) => a.at - b.at).map((r) => {
    const when = new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `• ${when} — ${r.text.slice(0, 60)} (id ${r.id})`;
  })].join('\n');
}

function startReminderLoop() {
  setInterval(async () => {
    const due = (state.reminders || []).filter((r) => r.at <= Date.now());
    if (!due.length) return;
    state.reminders = (state.reminders || []).filter((r) => r.at > Date.now());
    save();
    for (const r of due) {
      try { await send(r.chatId, r.threadId, `⏰ Напоминание: ${r.text}`, false); }
      catch (e) { console.error('reminder:', e.message); }
    }
  }, 20000);
}

module.exports = { addReminder, listReminders, startReminderLoop };
