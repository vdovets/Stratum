/**
 * @file src/features/telegram-tools.js
 * @role Инструменты Telegram (задание 5): ephemeral-ответы для ошибок и служебных
 *       сообщений, реакции-статусы на сообщениях-задачах, цвета и иконки тем по
 *       областям, меню-кнопка. Каждый API проверяется на доступность: недоступен —
 *       честный fallback, а не падение.
 * @exports ICON_COLORS, AREA_ICONS, REACTIONS, colorForArea,
 *          reactionFor, createTopic, sendEphemeral, setTaskReaction, ensureMenuButton,
 *          telegramToolFlags, resetEphemeralCapability
 * @uses config, lib/telegram, lib/areas
 * @invariants Ничего не бросает наружу: ошибка инструмента — строка в лог и fallback.
 *             Служебные темы не перекрашиваются, платные реакции не ставятся.
 */
'use strict';
const {
  TELEGRAM_EPHEMERAL, TELEGRAM_REACTIONS, TELEGRAM_TOPIC_ICONS,
  TELEGRAM_INLINE, TELEGRAM_MENU_BUTTON, EPHEMERAL_TTL_MS, REACTION_EMOJI, MINIAPP,
} = require('../config');
const { tg, keyboard: replyKeyboard } = require('../lib/telegram');
const { areaLabel } = require('../lib/areas');

/** Цвета тем из Bot API: синий, жёлтый, фиолетовый, зелёный, розовый, красный. */
const ICON_COLORS = Object.freeze({
  blue: 0x6FB9F0,
  yellow: 0xFFD67E,
  purple: 0xCB86DB,
  green: 0x8EEE98,
  pink: 0xFF93B2,
  red: 0xFB6F5F,
});

/** Область → цвет темы. Имя области — метка из lib/areas (последний сегмент пути). */
const AREA_ICONS = Object.freeze({
  workspace: ICON_COLORS.blue,
  crypto: ICON_COLORS.yellow,
  journal: ICON_COLORS.purple,
  tools: ICON_COLORS.green,
  portal: ICON_COLORS.pink,
});
const DEFAULT_COLOR = ICON_COLORS.blue;

/**
 * Набор, который принимает Bot API (setMessageReaction → REACTION_INVALID иначе).
 * ✅/⏳/❌ в него НЕ входят — статусы «готово/ждёт/ошибка» ближе всего к 👍/🤔/👎.
 */
const ALLOWED_REACTIONS = Object.freeze(new Set([
  '👍', '👎', '❤', '🔥', '🥰', '👏', '😁', '🤔', '🤨', '😱', '🎉', '🤩', '😍',
  '🐳', '🌭', '💯', '🤣', '⚡', '🍾', '💋', '😈', '😴', '😭', '😢', '💔',
  '🕊', '🗿', '👀',
]));

/** Статусы задач; эмодзи задаются конфигом REACTION_* и проверяются по набору Telegram. */
const REACTIONS = Object.freeze({ ...REACTION_EMOJI });

/** Цвет темы по области: неизвестная область получает цвет основной. */
function colorForArea(area) {
  const label = areaLabel(area).toLowerCase();
  return AREA_ICONS[label] || DEFAULT_COLOR;
}

/** Реакция для стадии; неизвестная стадия — пустая строка (не ставим ничего). */
function reactionFor(stage) {
  return REACTIONS[String(stage || '')] || '';
}

function telegramToolFlags() {
  return {
    ephemeral: TELEGRAM_EPHEMERAL,
    reactions: TELEGRAM_REACTIONS,
    topicIcons: TELEGRAM_TOPIC_ICONS,
    inline: TELEGRAM_INLINE,
    menuButton: TELEGRAM_MENU_BUTTON,
  };
}

/**
 * Создать тему с цветом области. Если Bot API не принял `icon_color` (старый
 * клиент/неизвестный цвет) — повторяем без него: тема важнее цвета.
 * @param {number} chatId
 * @param {string} name
 * @param {{area?:string, color?:number}} [options]
 * @returns {Promise<object>} ответ Bot API как у обычного createForumTopic
 */
async function createTopic(chatId, name, options = {}) {
  const payload = { chat_id: chatId, name: String(name || '').slice(0, 128) };
  if (TELEGRAM_TOPIC_ICONS) payload.icon_color = Number(options.color) || colorForArea(options.area);
  const first = await tg('createForumTopic', payload);
  if (first && first.ok) return first;
  if (payload.icon_color !== undefined && first && first.ok === false) {
    console.error('createForumTopic: icon_color не принят, создаю без цвета:', first.description);
    const plain = { chat_id: chatId, name: payload.name };
    return tg('createForumTopic', plain);
  }
  return first;
}

// Возможность ephemeral проверяется первым вызовом: если Bot API/клиент не умеет,
// дальше не тратим вызов на каждую ошибку, а сразу шлём обычное сообщение.
let ephemeralSupported = null;
const debugLogged = new Set();

function resetEphemeralCapability() {
  ephemeralSupported = null;
  debugLogged.clear();
}

/**
 * Ответ, который видит только автор: ошибки прав, «тема закрыта», «нет доступа».
 * Если ephemeral недоступен — обычное сообщение с пометкой «(только вам)» и
 * удаление через минуту (если прав хватает). Не бросает.
 *
 * @param {object} p
 * @param {number} p.chatId
 * @param {number} [p.threadId]
 * @param {string} [p.userId] telegram user id автора
 * @param {string} p.text
 * @param {boolean} [p.keyboard] добавить стандартные кнопки
 * @param {string} [p.reason] тег для лога (closed-topic, no-rights, …)
 * @returns {Promise<{ok:boolean, ephemeral:boolean, fallback:boolean}>}
 */
async function sendEphemeral({ chatId, threadId, userId, text, keyboard = false, reason = '' }) {
  const body = String(text || '').trim();
  if (!body) return { ok: false, ephemeral: false, fallback: false };
  const user = Number(userId) || 0;
  const canTry = TELEGRAM_EPHEMERAL && user > 0 && Number(chatId) < 0 && ephemeralSupported !== false;
  if (canTry) {
    const res = await tg('sendMessage', {
      chat_id: chatId,
      message_thread_id: threadId || undefined,
      text: body,
      ephemeral_message_parameters: { receiver_user_id: user },
      disable_web_page_preview: true,
    });
    if (res && res.ok) {
      ephemeralSupported = true;
      return { ok: true, ephemeral: true, fallback: false };
    }
    const description = String((res && res.description) || '');
    // Временный сбой (сеть, 429) — возможность не приговор: шлём обычное
    // сообщение сейчас (терять отказ нельзя), а следующий вызов снова попробует
    // ephemeral. 400 «не поддерживается» — API нет, переключаемся навсегда.
    const transient = Boolean(res && res.ok === false && (res.transport || /429|retry/i.test(description)));
    if (transient) {
      console.error('ephemeral: временный сбой, отправляю обычным:', description);
    } else {
      ephemeralSupported = false;
      console.log('ephemeral: API недоступен, перехожу на обычные сообщения:', description || 'unknown');
    }
  }
  // Fallback: обычное сообщение. Удаляем через минуту, чтобы не шуметь в группе.
  // Пометка — только когда ephemeral реально не сработал (не когда флаг выключен).
  const note = TELEGRAM_EPHEMERAL && ephemeralSupported === false ? ' (только вам)' : '';
  const sent = await tg('sendMessage', {
    chat_id: chatId,
    message_thread_id: threadId || undefined,
    text: body + note,
    reply_markup: keyboard ? replyKeyboard(chatId) : undefined,
    disable_web_page_preview: true,
  });
  const messageId = sent && sent.ok && sent.result ? sent.result.message_id : 0;
  if (messageId && EPHEMERAL_TTL_MS > 0) {
    const timer = setTimeout(() => {
      tg('deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => {});
    }, EPHEMERAL_TTL_MS);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  return { ok: Boolean(sent && sent.ok), ephemeral: false, fallback: true };
}

/**
 * Реакция-статус на сообщении-задаче. Не ошибка, если не вышло: лог debug,
 * ход продолжается. Платные реакции не ставим — только из списка REACTIONS.
 * @param {number} chatId
 * @param {number} messageId
 * @param {'queued'|'started'|'done'|'failed'} stage
 * @returns {Promise<{ok:boolean, skipped?:boolean, emoji?:string}>}
 */
async function setTaskReaction(chatId, messageId, stage) {
  if (!TELEGRAM_REACTIONS) return { ok: false, skipped: true };
  const emoji = reactionFor(stage);
  if (!emoji || !messageId || !chatId) return { ok: false, skipped: true };
  if (!ALLOWED_REACTIONS.has(emoji)) {
    if (!debugLogged.has('invalid')) {
      debugLogged.add('invalid');
      console.log('reaction:', stage, 'эмодзи', emoji, 'не из списка Telegram — пропускаю');
    }
    return { ok: false, skipped: true, emoji };
  }
  const res = await tg('setMessageReaction', {
    chat_id: chatId,
    message_id: Number(messageId),
    reaction: [{ type: 'emoji', emoji }],
  });
  if (res && res.ok) return { ok: true, emoji };
  const description = String((res && res.description) || '');
  if (!debugLogged.has(description)) {
    debugLogged.add(description);
    console.log('reaction:', stage, 'не поставлена:', description || 'unknown');
  }
  return { ok: false, emoji };
}

/**
 * Меню-кнопка бота. По умолчанию выключена: сейчас там меню команд, и подменять
 * его на Mini App без просьбы владельца нельзя. Включается TELEGRAM_MENU_BUTTON=1.
 * @returns {Promise<{ok:boolean, skipped?:boolean, url?:string}>}
 */
async function ensureMenuButton() {
  if (!TELEGRAM_MENU_BUTTON) return { ok: false, skipped: true };
  const url = String(MINIAPP || '');
  if (!/^https:\/\//.test(url)) return { ok: false, skipped: true };
  const res = await tg('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Портал', web_app: { url } },
  });
  if (res && res.ok) return { ok: true, url };
  console.log('menu button:', (res && res.description) || 'не установлена');
  return { ok: false, url };
}

module.exports = {
  ICON_COLORS, AREA_ICONS, REACTIONS, ALLOWED_REACTIONS,
  colorForArea, reactionFor, createTopic, sendEphemeral,
  setTaskReaction, ensureMenuButton, telegramToolFlags, resetEphemeralCapability,
};
