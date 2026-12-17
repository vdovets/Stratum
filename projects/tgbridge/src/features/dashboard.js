/**
 * @file src/features/dashboard.js
 * @role General-дашборд: одно закреплённое обновляемое сообщение в #General —
 *       статус бота, счётчики тем, вопросы и подтверждения, кнопки действий.
 * @exports DASHBOARD_MIN_EDIT_MS, DASHBOARD_INTERVAL_MS, dashboardText, dashboardMarkup,
 *          uptimeText, moscowTime, hashText, createDashboard, defaultDashboard
 * @uses store, bindings, topics-index, metrics, approvals, questions, telegram, config
 * @invariants Рендер чистый и тестируется без сети; правка не чаще раза в 60 секунд,
 *             одинаковый текст не редактируется; сообщение удалили — создаём новое
 *             и закрепляем; ошибки логируются и не роняют бота.
 */
'use strict';
const crypto = require('crypto');
const { state, save } = require('../store');
const bindings = require('./bindings');
const topicsIndex = require('./topics-index');
const metrics = require('./metrics');
const { tg, send } = require('../lib/telegram');
const { ALLOWED, ALLOWED_USERS } = require('../config');

const DASHBOARD_MIN_EDIT_MS = 60 * 1000;
const DASHBOARD_INTERVAL_MS = 5 * 60 * 1000;
const GENERAL_ID = 0;

/** Аптайм по-человечески: «1ч 20м», «20м», «<1м». */
function uptimeText(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return '<1м';
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}м`;
  return `${Math.floor(minutes / 60)}ч ${minutes % 60}м`;
}

/** Время обновления в часовом поясе владельца (МСК). */
function moscowTime(ts) {
  return new Date(Number(ts) || Date.now()).toLocaleTimeString('ru-RU', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  });
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Текст дашборда — чистая функция (тесты без Telegram).
 * @param {{version?:string, uptimeSec?:number, active?:number, queued?:number,
 *          themes?:{active?:number, archive?:number, service?:number},
 *          questions?:number, approvals?:number, tags?:{total?:number, top?:string}|null,
 *          updatedAt?:number}} data
 */
function dashboardText(data = {}) {
  const themes = data.themes || {};
  const lines = [
    '🛰 Stratum · General',
    `бот ${data.version || '—'} · up ${uptimeText(data.uptimeSec)} · active ${num(data.active)} · queued ${num(data.queued)}`,
    `Темы: ${num(themes.active)} ${topicsIndex.plural(num(themes.active), ['активная', 'активные', 'активных'])}`
      + ` · ${num(themes.archive)} архив`
      + ` · ${num(themes.service)} ${topicsIndex.plural(num(themes.service), ['служебная', 'служебные', 'служебных'])}`,
  ];
  // Строка тегов появится на этапе 2 (магазин тегов); пока данных нет — строки нет.
  if (data.tags && typeof data.tags === 'object') {
    lines.push(`Теги: ${num(data.tags.total)}${data.tags.top ? ' · ' + data.tags.top : ''}`);
  }
  lines.push(`Вопросы: ${num(data.questions)} · Подтверждения: ${num(data.approvals)}`);
  const waiting = data.waiting === undefined ? num(data.questions) + num(data.approvals) : num(data.waiting);
  lines.push(`Ждут ответа: ${waiting}`);
  lines.push(`Обновлено ${moscowTime(data.updatedAt)} МСК`);
  return lines.join('\n');
}

/** Кнопки дашборда: каталог тем, теги (этап 2), сессии, health, сверка, логи. */
function dashboardMarkup(options = {}) {
  const rows = [
    [{ text: '🗂 Темы', callback_data: 'tp:menu' }, { text: '🏷 Теги', callback_data: 'dash:tags' }],
    [{ text: '🧠 Сессии', callback_data: 'dash:sessions' }, { text: '🩺 Health', callback_data: 'dash:health' }],
    [{ text: '🔄 Сверка', callback_data: 'dash:reconcile' }, { text: '📜 Логи', callback_data: 'dash:logs' }],
  ];
  if (options.waitingUrl) rows.push([{ text: '⏳ Ждут ответа', url: options.waitingUrl }]);
  return { inline_keyboard: rows };
}

function waitingUrlOf() {
  try {
    const t = require("./waiting").waitingTarget();
    return t ? topicsIndex.topicUrl(t.chatId, t.threadId) : "";
  } catch { return ""; }
}

function hashText(text) {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex').slice(0, 16);
}

/**
 * Подпись для «без изменений — не редактировать»: строка времени обновления
 * в подпись не входит, иначе текст менялся бы на каждом круге.
 */
function signatureText(text) {
  return hashText(String(text || '').replace(/^Обновлено .*$/m, 'Обновлено'));
}

/** Сообщения, после которых правка невозможна: сообщения/чата нет — создаём заново. */
function isGone(reply) {
  return /MESSAGE_ID_INVALID|message to edit not found|message can't be edited|MESSAGE_NOT_FOUND|chat not found|bot was kicked|bot is not a member/i
    .test(String((reply && reply.description) || ''));
}

function isSame(reply) {
  return /message is not modified/i.test(String((reply && reply.description) || ''));
}

/** Личка владельца: первый положительный id из ALLOWED_USERS (для предупреждений). */
function ownerChatId() {
  return (ALLOWED_USERS || []).map(String).find((id) => /^\d+$/.test(id)) || '';
}

/**
 * Создать дашборд с внедряемыми зависимостями (тесты — без сети).
 * @param {{store?:object, bindings?:object, topicsIndex?:object, metrics?:object,
 *          approvals?:object, questions?:object, tg?:Function, send?:Function,
 *          config?:object, version?:string, log?:object, now?:Function}} [options]
 */
function createDashboard(options = {}) {
  const store = options.store || { state, save };
  const model = options.bindings || bindings;
  const index = options.topicsIndex || topicsIndex;
  const snapshots = options.metrics || metrics;
  const approvalsApi = options.approvals || null;
  const questionsApi = options.questions || null;
  const tgImpl = options.tg || tg;
  const sendImpl = options.send || send;
  const config = options.config || { ALLOWED, ALLOWED_USERS };
  const version = options.version || require('../../package.json').version;
  const log = options.log || console;
  const now = options.now || (() => Date.now());

  let pinWarned = false;
  let timer = null;

  function approvalsOpen() {
    try {
      const api = approvalsApi || require('./approvals');
      return Number(api.health().approvals.open) || 0;
    } catch { return 0; }
  }

  function questionsOpen() {
    try {
      const api = questionsApi || require('./questions');
      return Number(api.questionStats().open) || 0;
    } catch { return 0; }
  }

  function themeCounts(chatId) {
    const recs = model.list().filter((rec) => Number(rec.chatId) === Number(chatId));
    return index.countsOf(recs);
  }

  /**
   * Строка тегов на экране бота (задание 3): сколько ручных меток и топ-3.
   * Считается из привязок в момент рендера — своего счётчика в state нет.
   */
  function tagsData() {
    try {
      const tags = require('./tags');
      const counts = tags.tagCounts(model.list());
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      if (!total) return null;
      const top = Object.entries(counts)
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ru'))
        .slice(0, 3).map(([tag, n]) => `#${tag} ${n}`).join(' · ');
      return { total, top };
    } catch { return null; }
  }

  /** Данные дашборда: только чтение состояния, без сети. */
  function collect(chatId) {
    const snap = snapshots.snapshot();
    return {
      version,
      uptimeSec: snap.uptimeSec,
      active: snap.queue.active,
      queued: snap.queue.now,
      themes: themeCounts(chatId),
      questions: questionsOpen(),
      approvals: approvalsOpen(),
      waiting: (() => {
        try { return require("./waiting").waitingTarget() ? questionsOpen() + approvalsOpen() : 0; } catch { return 0; }
      })(),
      waitingUrl: (() => {
        try {
          const t = require("./waiting").waitingTarget();
          return t ? topicsIndex.topicUrl(t.chatId, t.threadId) : "";
        } catch { return ""; }
      })(),
      tags: tagsData(),
      updatedAt: now(),
    };
  }

  function render(chatId) {
    return dashboardText(collect(chatId));
  }

  function remember(chatId, patch) {
    store.state.dashboard = { chatId: Number(chatId), ...(store.state.dashboard || {}), ...patch };
    store.save();
    return store.state.dashboard;
  }

  async function warnPinnedFailed(chatId, description) {
    if (pinWarned) return;
    pinWarned = true;
    const text = `⚠️ Дашборд создан, но закрепить не удалось: ${String(description || 'нет прав').slice(0, 120)}.\n`
      + 'Дайте боту право «Закреплять сообщения» или закрепите сообщение вручную — обновляться он будет и без закрепления.';
    try { await sendImpl(ownerChatId() || chatId, GENERAL_ID, text, false); }
    catch (e) { log.error('dashboard: предупреждение владельцу:', e.message); }
  }

  /** Создать сообщение дашборда и закрепить его. */
  async function create(chatId, text = render(chatId)) {
    const sent = await tgImpl('sendMessage', {
      chat_id: chatId, text, reply_markup: dashboardMarkup({ waitingUrl: waitingUrlOf() }), disable_web_page_preview: true,
    });
    if (!sent || !sent.ok) {
      log.error('dashboard: сообщение не отправлено:', sent && sent.description);
      return { ok: false, error: (sent && sent.description) || 'send' };
    }
    const messageId = sent.result && sent.result.message_id;
    const pin = await tgImpl('pinChatMessage', {
      chat_id: chatId, message_id: messageId, disable_notification: true,
    });
    const pinned = Boolean(pin && pin.ok);
    remember(chatId, {
      messageId, pinned, hash: signatureText(text), editedAt: now(), updatedAt: now(),
      pinnedAt: pinned ? now() : 0,
    });
    if (!pinned) await warnPinnedFailed(chatId, pin && pin.description);
    return { ok: true, created: true, messageId, pinned };
  }

  /**
   * Обновить дашборд: editMessageText того же сообщения.
   * @param {{force?:boolean, chatId?:number}} [options] force — без троттлинга (команда, кнопка)
   */
  async function refresh(options = {}) {
    const rec = store.state && store.state.dashboard;
    if (!rec || !rec.chatId || !rec.messageId) return { ok: false, reason: 'none' };
    if (options.chatId && Number(options.chatId) !== Number(rec.chatId)) return { ok: false, reason: 'other-chat' };
    const text = render(rec.chatId);
    const hash = signatureText(text);
    const sameText = rec.hash === hash;
    const tooSoon = now() - (rec.editedAt || 0) < DASHBOARD_MIN_EDIT_MS;
    if (!options.force && sameText) return { ok: true, skipped: 'same' };
    if (!options.force && tooSoon) return { ok: true, skipped: 'throttle' };

    const res = await tgImpl('editMessageText', {
      chat_id: rec.chatId, message_id: rec.messageId,
      text, reply_markup: dashboardMarkup({ waitingUrl: waitingUrlOf() }), disable_web_page_preview: true,
    });
    if (res && res.ok) {
      remember(rec.chatId, { hash, editedAt: now(), updatedAt: now() });
      return { ok: true, edited: true };
    }
    if (isSame(res)) {
      remember(rec.chatId, { hash, editedAt: now(), updatedAt: now() });
      return { ok: true, skipped: 'same' };
    }
    if (isGone(res)) {
      log.error('dashboard: сообщение пропало, создаю новое:', res && res.description);
      return create(rec.chatId, text);
    }
    // Частые правки Telegram ограничивает (429): ждём следующего круга, не шумим.
    if (res && res.error_code === 429) return { ok: false, reason: 'rate-limit' };
    log.error('dashboard: правка не удалась:', res && res.description);
    return { ok: false, error: (res && res.description) || 'edit' };
  }

  /** Команда /dashboard: создать или обновить и закрепить. */
  async function ensure(chatId, threadId = GENERAL_ID) {
    const rec = store.state && store.state.dashboard;
    if (rec && Number(rec.chatId) === Number(chatId) && rec.messageId) {
      const res = await refresh({ force: true, chatId });
      if (res && res.created) return res;
      if (res && res.ok) {
        // Пользователь ждёт «закреплено»: перезакрепим, если запись говорит, что не вышло.
        if (!store.state.dashboard.pinned) {
          const pin = await tgImpl('pinChatMessage', {
            chat_id: chatId, message_id: store.state.dashboard.messageId, disable_notification: true,
          });
          if (pin && pin.ok) remember(chatId, { pinned: true, pinnedAt: now() });
        }
        return {
          ok: true, created: false, messageId: store.state.dashboard.messageId,
          pinned: Boolean(store.state.dashboard.pinned),
        };
      }
      if (res && res.reason === 'rate-limit') return { ok: true, created: false, messageId: rec.messageId, pinned: Boolean(rec.pinned) };
      // Правка не удалась (не «сообщение пропало») — новое сообщение не создаём,
      // иначе на каждый круг появлялся бы ещё один дашборд.
      return { ok: false, error: (res && res.error) || 'edit' };
    }
    return create(chatId);
  }

  /** Старт бота: обновить существующий дашборд (если он есть), новый сам не создаём. */
  async function ensureOnStart() {
    const rec = store.state && store.state.dashboard;
    if (!rec || !rec.chatId) return { ok: false, reason: 'none' };
    const chats = (config.ALLOWED || []).map(String);
    if (chats.length && !chats.includes(String(rec.chatId))) return { ok: false, reason: 'not-allowed' };
    return refresh();
  }

  function startLoop(ms = DASHBOARD_INTERVAL_MS) {
    if (timer) return timer;
    timer = setInterval(() => {
      refresh().catch((e) => log.error('dashboard:', e.message));
    }, ms);
    if (timer.unref) timer.unref();
    return timer;
  }

  function stopLoop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { collect, render, create, refresh, ensure, ensureOnStart, startLoop, stopLoop };
}

const defaultDashboard = createDashboard();

module.exports = {
  DASHBOARD_MIN_EDIT_MS, DASHBOARD_INTERVAL_MS,
  dashboardText, dashboardMarkup, uptimeText, moscowTime, hashText, signatureText,
  createDashboard, defaultDashboard,
};
