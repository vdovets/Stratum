/**
 * @file src/features/notifications.js
 * @role Шина системных уведомлений: события журнала и POST /notify → тема сессии
 *       (или «Алерты», если темы нет), с дедупом по ключу.
 * @exports notify, notifyEvent, formatTurnEnd, formatJobSettled, rules,
 *          handleNotifyRequest, stats, reset
 * @uses alerts, bindings, config, lib/telegram, lib/text
 * @invariants Одно событие — одно сообщение: ключ `sessionId:event:seq` (или свой
 *             `dedupeKey`) помнит доставку 10 минут. Ничего не бросает наружу:
 *             сбой доставки считается и не ломает ход.
 *
 * Каналы «Триплекса» (§5.8): push на телефон — плагин `@stratum/push` (его не
 * трогаем), веб — существующие тосты, Telegram — этот модуль. Дедуп у каждого
 * канала свой, поэтому ключ совпадает по смыслу (`sessionId:event:seq`), а не по
 * состоянию: мост не знает, было ли уже push-уведомление.
 */

'use strict';

const { readJson } = require('../lib/http-json');
const DEDUPE_TTL_MS = 10 * 60 * 1000;
const { resolveTarget } = require('../lib/topic-address');
const { TOPIC_ALIASES } = require('../config');
// «Человек здесь»: пока вкладка видима, уведомление в тему — шум (ТЗ §5.8).
const presence = require('./presence');
const MAX_KEYS = 2000;
const MAX_TEXT = 3000;
const JOB_LABEL_LIMIT = 100;

const seen = new Map();   // key -> время доставки
const counters = { delivered: 0, skipped: 0, skippedVisible: 0, failed: 0, fromEvents: 0, fromRequest: 0 };

/** Правила классов уведомлений: А — ошибки и отмена хода; Б — фон и конец веб-хода. */
function rules(cfg) {
  const source = (cfg && cfg.cfgBridge) || require('../config').cfgBridge;
  const flag = (value, fallback) => (value === undefined || value === '' ? fallback : !/^(0|off|false|no)$/i.test(String(value)));
  return {
    turnEnd: flag(source.NOTIFY_TURN, true),          // конец веб-хода с превью (класс Б)
    turnError: flag(source.NOTIFY_ERRORS, true),      // ход упал или отменён (класс А)
    job: flag(source.NOTIFY_JOBS, true),              // фоновое задание завершилось (класс Б)
    toolError: flag(source.NOTIFY_TOOL_ERRORS, false),  // ошибка инструмента — по умолчанию выкл
  };
}

/** Пора ли отправлять: false — такой ключ уже доставлен недавно. */
function fresh(key, now = Date.now()) {
  if (!key) return true;
  const at = seen.get(key);
  if (at !== undefined && now - at < DEDUPE_TTL_MS) return false;
  seen.set(key, now);
  if (seen.size > MAX_KEYS) {
    for (const [k, ts] of seen) {
      if (now - ts >= DEDUPE_TTL_MS) seen.delete(k);
    }
    while (seen.size > MAX_KEYS) seen.delete(seen.keys().next().value);
  }
  return true;
}

/** Активная привязка сессии к теме — та же, что у зеркала и карточек. */
function topicOf(sessionId) {
  if (!sessionId) return null;
  const bindingModel = require('./bindings');
  const entry = bindingModel.list().find((b) => b.sessionId === sessionId && b.status === 'active');
  if (!entry || !entry.chatId) return null;
  return { chatId: entry.chatId, threadId: Number(entry.threadId) || 0 };
}

/** Кому слать, если темы нет: тема «Алерты» (или личка/группа из конфига). */
/** Кому слать, если темы нет: тема «Алерты» (отдельный модуль — без цикла require). */
async function postFallback(text) {
  const { postAlert } = require('./alerts');
  try {
    // postAlert отдаёт результат: отказ в «Алертах» — это отказ доставки,
    // а не тихое «доставлено» (долг этапа 4 — иначе `notifications.failed` врёт).
    const result = await postAlert(text);
    if (result && result.ok === false) {
      return { ok: false, error: result.error || 'alert failed', fallback: true };
    }
    return { ok: true, fallback: true };
  } catch (e) { return { ok: false, error: e.message, fallback: true }; }
}

/**
 * Отправить уведомление.
 * @param {{sessionId?:string, kind?:string, text:string, dedupeKey?:string,
 *          target?(string|{chatId:string|number, threadId?:number}),
 *          buttons?(Array<{text:string,data:string}>|Array<Array<{text:string,data:string}>>)}} input
 *          `target` — адресат по имени темы (`TOPIC_ALIASES`) или явный чат/тема;
 *          приоритет: target → привязка sessionId → «Алерты».
 * @returns {Promise<{ok:boolean, skipped?:boolean, fallback?:boolean, error?:string}>}
 */
async function notify(input = {}) {
  // Адресат разрешаем ДО дедупа: неизвестная тема — ошибка, а не съеденный ключ.
  const resolved = resolveTarget(input.target, TOPIC_ALIASES);
  if (!resolved.ok) {
    counters.failed += 1;
    return { ok: false, error: resolved.error };
  }
  const text = String(input.text || '').trim();
  if (!text) return { ok: false, skipped: true, error: 'пустой текст' };
  const body = text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + '…' : text;
  // Дедуп — только по явному ключу (событие: `sessionId:type:seq`; приёмник: свой
  // `dedupeKey`). Без ключа два разных уведомления не должны глушить друг друга.
  const key = String(input.dedupeKey || '');
  if (!fresh(key)) {
    counters.skipped += 1;
    return { ok: true, skipped: true };
  }
  const topic = resolved.topic || topicOf(input.sessionId);
  // Явный адресат обязан быть в белом списке чатов: /notify без токена, граница — контур.
  if (topic && resolved.topic) {
    const allowed = (require('../config').ALLOWED || []).map((id) => String(id));
    // Пустой список = в конфиге нет белого списка (тесты); в проде он всегда задан.
    if (allowed.length && !allowed.includes(String(topic.chatId))) {
      counters.failed += 1;
      return { ok: false, error: 'чат не разрешён: ' + topic.chatId };
    }
  }
  // Тишина, пока вкладка видима: человек и так видит тост в вебе (ТЗ §5.8).
  // Карточки вопросов и подтверждений идут своими маршрутами — их не гасим.
  if (presence.quiet() && !input.force) {
    counters.skippedVisible += 1;
    return { ok: true, skipped: true, reason: 'visible' };
  }
  if (!topic) {
    const result = await postFallback(body);
    if (result.ok) counters.delivered += 1;
    else { counters.failed += 1; if (key) seen.delete(key); }
    return result;
  }
  const inline = normalizeButtons(input.buttons);
  try {
    const { send, sendWith } = require('../lib/telegram');
    // Телеграм может ответить 429 — ждём столько, сколько он просит, и повторяем:
    // уведомление класса А терять нельзя (зеркало так уже делает).
    const deliver = require('../lib/deliver');
    const result = inline
      ? await deliver.retryCall({
          label: 'notify', delay: input.delay, log: input.log || console,
          request: () => sendWith(topic.chatId, topic.threadId, body,
            { inline_keyboard: inline }, { retry: false }),
        })
      : await deliver.deliverWithRetry({
          send, chatId: topic.chatId, threadId: topic.threadId, text: body,
          delay: input.delay, log: input.log || console, label: 'notify',
        });
    if (result && result.ok === false) {
      counters.failed += 1;
      // Ключ не закрепляем: следующий повтор (догон, повторный вызов) должен уйти.
      if (key) seen.delete(key);
      return { ok: false, error: result.error || result.description || 'send failed' };
    }
    counters.delivered += 1;
    return { ok: true };
  } catch (e) {
    counters.failed += 1;
    if (key) seen.delete(key);
    return { ok: false, error: e.message };
  }
}

/**
 * Кнопки уведомления → inline_keyboard. Плоский список — одна строка на кнопку;
 * массив массивов — как передали. Кнопка: {text, data} (data → callback_data).
 */
function normalizeButtons(input) {
  if (!Array.isArray(input) || input.length === 0) return null;
  const toBtn = (b) => {
    if (!b || !b.text) return null;
    const data = String(b.data || b.callbackData || '');
    if (!data || data.length > 64) return null;
    return { text: String(b.text).slice(0, 40), callback_data: data };
  };
  const rows = input.map((row) => (Array.isArray(row) ? row.map(toBtn).filter(Boolean) : [toBtn(row)].filter(Boolean)))
    .filter((row) => row.length > 0);
  if (rows.length === 0) return null;
  return rows.slice(0, 8);
}

/** Конец хода: ошибка/отмена — класс А, завершение веб-хода — класс Б с превью. */
function formatTurnEnd({ reason, steps = 0, durationMs = 0, preview = '' } = {}) {
  const kind = (reason && reason.kind) || 'completed';
  const tail = preview ? `\n«${String(preview).replace(/\s+/g, ' ').trim()}»` : '';
  const taken = steps ? ` · шагов ${steps}` : '';
  const time = durationMs > 0 ? ` · ${require('../lib/text').human(durationMs)}` : '';
  if (kind === 'error') {
    const message = (reason && reason.error && (reason.error.message || reason.error.code)) || 'без текста ошибки';
    return `⚠️ Ход прерван ошибкой: ${String(message).slice(0, 300)}${tail}`;
  }
  if (kind === 'aborted') {
    const cause = (reason && reason.reason && reason.reason.kind) || 'user';
    return `⏹ Ход остановлен (${cause})${taken}${time}${tail}`;
  }
  return `✅ Ход завершён${taken}${time}${tail}`;
}

/** Фоновое задание: завершилось, упало или остановлено. */
function formatJobSettled(job = {}) {
  const label = String(job.label || job.jobId || 'задание').replace(/\s+/g, ' ').trim().slice(0, JOB_LABEL_LIMIT);
  const ms = Number(job.finishedAt) - Number(job.startedAt);
  const time = Number.isFinite(ms) && ms > 0 ? ` · ${require('../lib/text').human(ms)}` : '';
  const status = job.status || 'completed';
  if (status === 'failed') {
    const detail = job.detail ? `: ${String(job.detail).replace(/\s+/g, ' ').slice(0, 200)}` : '';
    return `⚠️ Фоновое задание упало: ${label}${time}${detail}`;
  }
  if (status === 'killed') return `⏹ Фоновое задание остановлено: ${label}${time}`;
  return `🧾 Фоновое задание завершено: ${label}${time}`;
}

/**
 * Уведомление по событию журнала: правило класса + текст + ключ дедупа.
 * @param {{sessionId:string, ev:object, turn?:object, options?:object}} input
 * @returns {Promise<object|null>} null — уведомление не положено
 */
async function notifyEvent({ sessionId, ev, turn, options = {} } = {}) {
  const event = ev || {};
  const flags = rules(options.config);
  const key = `${sessionId}:${event.type}:${event.seq}`;
  const data = event.data || {};
  if (event.type === 'turn/end') {
    const kind = (data.reason && data.reason.kind) || 'completed';
    const isError = kind === 'error' || kind === 'aborted';
    if (isError && !flags.turnError) return null;
    if (!isError && !flags.turnEnd) return null;
    const text = formatTurnEnd({
      reason: data.reason,
      steps: (turn && turn.steps) || 0,
      durationMs: turn && turn.startedAt ? Math.max(0, Date.now() - turn.startedAt) : 0,
      preview: (turn && turn.lastAssistant) || '',
    });
    counters.fromEvents += 1;
    return notify({ sessionId, kind: 'turn/end', text, dedupeKey: key });
  }
  if (event.type === 'job/settled') {
    if (!flags.job) return null;
    counters.fromEvents += 1;
    return notify({ sessionId, kind: 'job/settled', text: formatJobSettled(data), dedupeKey: key });
  }
  if (event.type === 'tool/result' && flags.toolError) {
    const failed = data.error != null || (data.message && data.message.isError === true);
    if (!failed) return null;
    const name = (data.error && (data.error.code || data.error.reason)) || 'инструмент';
    counters.fromEvents += 1;
    return notify({ sessionId, kind: 'tool/result', text: `⚠️ Ошибка инструмента: ${String(name).slice(0, 200)}`, dedupeKey: key });
  }
  return null;
}


/**
 * POST /notify — приёмник для плагинов и скриптов: `{sessionId?, kind?, text, dedupeKey?}`.
 * Соединение не висит: уведомление не ждёт ответа человека.
 */
async function handleNotifyRequest(req, res) {
  let payload;
  try { payload = await readJson(req); } catch (error) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: error.message || 'bad json' }));
    return;
  }
  const text = String((payload && payload.text) || '').trim();
  if (!text) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'text обязателен' }));
    return;
  }
  counters.fromRequest += 1;
  const result = await notify({
    sessionId: payload.sessionId,
    kind: payload.kind || 'notify',
    text,
    dedupeKey: payload.dedupeKey,
    target: payload.target,
    buttons: payload.buttons,
  });
  const where = result.ok ? (payload.target ? '→' + JSON.stringify(payload.target) : '') : '';
  console.log('notify:', String(payload.sessionId || '').slice(0, 16), payload.kind || 'notify', where,
    result.skipped ? 'дубль' : result.ok ? 'доставлено' : 'ошибка');
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({
    ok: Boolean(result.ok), skipped: Boolean(result.skipped), fallback: Boolean(result.fallback),
    // Причину отказа отдаём клиенту: приёмник различит «дубль» и «неизвестная тема».
    ...(result.ok ? {} : { error: result.error || 'notify failed' }),
  }));
}

/** Счётчики для /health и /metrics. */
function stats() {
  return { delivered: counters.delivered, skipped: counters.skipped, skippedVisible: counters.skippedVisible,
    failed: counters.failed, fromEvents: counters.fromEvents, fromRequest: counters.fromRequest, keys: seen.size };
}

/** Сброс состояния (тесты). */
function reset() {
  seen.clear();
  for (const key of Object.keys(counters)) counters[key] = 0;
}

module.exports = {
  notify, notifyEvent, formatTurnEnd, formatJobSettled, rules,
  handleNotifyRequest, stats, reset,
};
