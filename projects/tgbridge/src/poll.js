/**
 * @file src/poll.js
 * @role Долгий опрос getUpdates и регистрация меню команд в Telegram.
 * @exports poll, setBotCommands
 * @uses telegram, store, handlers, features/inline, ui, log-throttle
 * @invariants Один поллер на процесс; offset сохраняется после пачки;
 *             транспортный сбой пишется одной строкой на окно, а не на каждую попытку.
 */
const { tg } = require('./lib/telegram');
const { state, save } = require('./store');
const { handleMessage, handleCallback, handleChatMember } = require('./handlers');
const { handleInlineQuery } = require('./features/inline');
const { BOT_COMMANDS } = require('./ui');
const { createNoiseGate } = require('./lib/log-throttle');

// Пауза перед следующей попыткой: и после сетевого сбоя, и после ответа Telegram с ошибкой.
const RETRY_MS = 3000;
// Как часто повторять строку про недоступную сеть: одна строка на окно, а не на попытку.
const WARN_MS = 5 * 60 * 1000;


/**
 * Долгий опрос. Возвращает управление только при maxIterations (тесты);
 * в бою крутится вечно и сам не падает.
 *
 * @param {{tg?: Function, log?: object, sleep?: Function, now?: () => number,
 *          maxIterations?: number}} [options]
 */
async function poll(options = {}) {
  const tgCall = options.tg || tg;
  const log = options.log || console;
  const sleep = options.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const maxIterations = Number(options.maxIterations) || Infinity;
  const gate = createNoiseGate({ windowMs: WARN_MS, log, now: options.now });

  for (let i = 0; i < maxIterations; i++) {
    try {
      const r = await tgCall(
        'getUpdates',
        { offset: state.offset, timeout: 30, allowed_updates: ['message', 'callback_query', 'my_chat_member', 'inline_query'] },
        { quietTransport: true },
      );

      // Сеть не ответила вовсе: пишем с приглушением, чтобы обрыв не залил лог.
      if (r && r.transport) {
        gate.fail(`poll: getUpdates не дошёл: ${r.error || 'сеть недоступна'}`);
        await sleep(RETRY_MS);
        continue;
      }

      gate.recovered('poll: связь с Telegram восстановлена');

      if (!r || !r.ok) { await sleep(RETRY_MS); continue; }

      const updates = Array.isArray(r.result) ? r.result : [];
      for (const u of updates) {
        state.offset = u.update_id + 1;
        if (u.callback_query) { handleCallback(u.callback_query).catch(e => console.error('cb:', e.message)); continue; }
        // Вход в группу: если темы включены, #General сразу получает постоянную сессию.
        if (u.my_chat_member) { handleChatMember(u.my_chat_member).catch(e => console.error('chat_member:', e.message)); continue; }
        // Инлайн `@bot <текст>`: поиск тем и сессий, только для своих (задание 5).
        if (u.inline_query) { handleInlineQuery(u.inline_query).catch(e => console.error('inline:', e.message)); continue; }
        const msg = u.message;
        if (!msg || (msg.from && msg.from.is_bot)) continue;
        handleMessage(msg).catch(e => console.error('handle:', e.message));
      }
      if (updates.length) save();
    } catch (e) {
      // Здесь только наши ошибки разбора/обработки: сеть уже отсечена выше.
      log.error('poll:', e.message);
      await sleep(RETRY_MS);
    }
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
