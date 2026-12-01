/**
 * @file src/poll.js
 * @role Долгий опрос getUpdates и регистрация меню команд в Telegram.
 * @exports poll, setBotCommands
 * @uses telegram, store, handlers, ui
 * @invariants Один поллер на процесс; offset сохраняется после пачки.
 */
const { tg } = require('./lib/telegram');
const { state, save } = require('./store');
const { handleMessage, handleCallback } = require('./handlers');
const { BOT_COMMANDS } = require('./ui');


async function poll() {
  while (true) {
    try {
      const r = await tg('getUpdates', { offset: state.offset, timeout: 30, allowed_updates: ['message', 'callback_query'] });
      if (r.ok) {
        for (const u of r.result) {
          state.offset = u.update_id + 1;
          if (u.callback_query) { handleCallback(u.callback_query).catch(e => console.error('cb:', e.message)); continue; }
          const msg = u.message;
          if (!msg || (msg.from && msg.from.is_bot)) continue;
          handleMessage(msg).catch(e => console.error('handle:', e.message));
        }
        if (r.result.length) save();
      }
    } catch (e) { console.error('poll:', e.message); await new Promise(r => setTimeout(r, 3000)); }
  }
}

async function setBotCommands() {
  try {
    await tg('setMyCommands', { commands: BOT_COMMANDS.map(([command, description]) => ({ command, description })) });
    await tg('setMyShortDescription', { short_description: 'Агент DSH: сервер, код, Яндекс 360 — прямо из Telegram' });
    await tg('setMyDescription', {
      description: 'Тонкий клиент DSH. Тема в группе = сессия агента в вебе. Команды и кнопки — /help.',
    });
    console.log('bot: меню команд установлено (', BOT_COMMANDS.length, 'шт )');
  } catch (e) {
    console.error('bot: не смог установить меню:', e.message);
  }
}

module.exports = { poll, setBotCommands };
