/**
 * @file src/features/watchers.js
 * @role Постоянные слушатели привязанных сессий: один watcher на сессию, несколько целей, backoff.
 * @exports createWatchers, ensureWatcher, addTarget, removeTarget, setTelegramTurn, sync, startWatchers,
 *          stop, stopAll, size, stats, debugState, muteModelNotice
 * @uses client, telegram, text, mirror, bindings
 * @invariants Один watcher на сессию; нет целей — watcher остановлен; stale/not-found не спамит;
 *             пропуск на реконнекте догоняется через session/page, иначе помечается один раз;
 *             ходы, начатые в Telegram, не дублируются зеркалом ответов из веба.
 */
'use strict';
const { keyOf, parseKey, activeTargets, list } = require('./bindings');
const { messageText, fileButtons } = require('../lib/text');
const { skipMirror, wasOurPrompt } = require('../lib/mirror');
const { createNoiseGate } = require('../lib/log-throttle');
const { retryAfterSeconds, deliverWithRetry } = require('../lib/deliver');
const { state, save } = require('../store');
const plan = require('./plan');
const BACKOFF_MS = [3000, 30000, 5 * 60 * 1000];
const MAX_CONSECUTIVE_ERRORS = 5;
const RECONNECT_MS = 1000;
const FOLLOW_TIMEOUT_MS = 30 * 60 * 1000;
const SEEN_LIMIT = 500;   // сколько последних id помним для дедупликации зеркала
// План меняется на каждом шаге, поэтому авто-пост склеивается: не чаще одной
// строки в PLAN_NOTICE_GAP_MS — с последним состоянием, а не очередью строк.
const PLAN_NOTICE_GAP_MS = 10 * 1000;
const MODEL_NOTICE_SILENCE_MS = 60 * 1000;
// События-новости: из них в тему уходит строка (тот же список — при догоне).
const NOTICE_EVENTS = new Set(['todo/write', 'model/selection', 'goal/change', 'plan/mode']);
// События, из которых считается авто-тег (#tool, #approval, #question, #plan, ...).
// Пишем их в аудит тегов один раз на seq: догон после реконнекта не раздувает файл.
const AUTO_TAG_EVENTS = new Set([
  'tool/call', 'approval/asked', 'todo/write', 'plan/mode', 'goal/change', 'model/selection', 'session/attachment',
]);
function isGoneError(err) {
  const text = String((err && (err.code || err.message)) || '');
  return /not.?found|404/i.test(text);
}

/** Штатное завершение follow по FOLLOW_TIMEOUT_MS — это переподписка, а не сбой. */
function isFollowTimeout(err) {
  return /таймаут потока/.test(String((err && err.message) || ''));
}

function shortId(id) { return String(id || '').slice(0, 16); }

/** Сколько страниц журнала максимум листаем при догоне (≈ 200 сообщений каждая). */
const CATCHUP_MAX_PAGES = 25;

/**
 * Страницы журнала от `to` назад до `from`: `session/page` отдаёт окно и `hasMore`.
 * Без этого простой длиннее одного окна ({@link CATCHUP_MAX_PAGES} × 200) терялся бы молча.
 * @param {object} api клиент DSH
 * @param {string} sessionId
 * @param {number} from сохранённый курсор (не включается)
 * @param {number} to текущий курсор сессии (включается)
 * @returns {Promise<Array<object>>} события по возрастанию seq, без дублей
 */
async function collectGap(api, sessionId, from, to) {
  const seen = new Map();
  let through = to;
  for (let page = 0; page < CATCHUP_MAX_PAGES; page += 1) {
    const res = await api.call('session/page', {
      request: { address: api.address(sessionId), throughSeq: through, maxMessages: 200 },
    });
    const records = (res && res.records) || [];
    let oldest = null;
    for (const record of records) {
      const ev = record && record.event;
      if (!ev || !Number.isFinite(Number(ev.seq))) continue;
      const seq = Number(ev.seq);
      if (seq <= from || seq > to) continue;
      if (!seen.has(seq)) seen.set(seq, ev);
      if (oldest === null || seq < oldest) oldest = seq;
    }
    if (!res || !res.hasMore) break;
    if (oldest === null) {
      // Записей в окне нет, а страницы есть — шагаем по курсору вниз, чтобы не встать.
      const next = Number(res.cursor) - 1;
      if (!Number.isFinite(next) || next <= from) break;
      through = next;
      continue;
    }
    if (oldest <= from + 1) break;
    through = oldest - 1;
  }
  return [...seen.values()].sort((a, b) => Number(a.seq) - Number(b.seq));
}

/**
 * Создать менеджер watcher'ов. Зависимости инжектируются — тесты работают без сети.
 * @param {{getApi?:Function, send?:Function, delay?:Function, log?:object, backoff?:number[],
 *          maxErrors?:number, onGone?:Function, notifyGeneral?:Function,
 *          now?:Function, schedule?:Function, planGapMs?:number}} options
 * @param {{getApi?:Function, send?:Function, sendButtons?:Function, sendImage?:Function,
 *          delay?:Function, log?:object, backoff?:number[],
 *          maxErrors?:number, onGone?:Function, notifyGeneral?:Function,
 *          now?:Function, schedule?:Function, planGapMs?:number}} options
 */
function createWatchers(options = {}) {
  const getApiImpl = options.getApi || (() => require('../dsh/client').getApi());
  const sendImpl = options.send
    || ((chatId, threadId, text, kb) => require('../lib/telegram').send(chatId, threadId, text, kb));
  // Кнопки и фото — отдельные вызовы: у send 4-й аргумент — флаг клавиатуры, а не разметка.
  const sendButtonsImpl = options.sendButtons
    || ((chatId, threadId, text, markup) => require('../lib/telegram').sendWith(chatId, threadId, text, markup));
  const sendImageImpl = options.sendImage
    || ((chatId, threadId, data, mediaType, name) => require('../lib/telegram').sendImageBase64(chatId, threadId, data, mediaType, name));
  const delay = options.delay || ((ms) => new Promise((resolve) => { setTimeout(resolve, ms); }));
  const log = options.log || console;
  const backoff = options.backoff || BACKOFF_MS;
  const maxErrors = options.maxErrors || MAX_CONSECUTIVE_ERRORS;
  const onGone = options.onGone || ((sessionId, error) => require('./reconcile').markStaleAndNotify(sessionId, error));
  // Часы и планировщик инжектируются: склейку авто-поста плана можно проверить без ожидания.
  const now = options.now || (() => Date.now());
  const schedule = options.schedule || ((ms, cb) => setTimeout(cb, ms));
  const planGapMs = options.planGapMs === undefined ? PLAN_NOTICE_GAP_MS : Number(options.planGapMs);
  // Сессии, где модель только что меняли из Telegram: команда уже ответила,
  // зеркальная строка «🧠 Модель: …» была бы повтором (этап 3).
  const modelSilence = new Map();
  const notifyGeneral = options.notifyGeneral || ((text) => {
    const { GROUP_ID } = require('../config');
    if (!GROUP_ID) return Promise.resolve({ ok: true });
    return sendImpl(GROUP_ID, 0, text, false);
  });
  // Уведомления (этап 4): инжектируется, чтобы тест видел тексты без Telegram.
  const notifyEventImpl = options.notifyEvent
    || ((input) => require('./notifications').notifyEvent(input));
  // Теги (задание 2): хэштеги из веба — в индекс, авто-события — в аудит.
  // Инжектируется, чтобы тесты не писали в /data.
  const indexTagsImpl = options.indexTags
    || ((input) => require('./tag-index').record(input));
  const recordAutoTagsImpl = options.recordAutoTags
    || ((input) => require('./tag-audit').record(input));


  const watchers = new Map();
  // Сессии, в которых сейчас идёт ход из Telegram: их ответы уже отправляет tasks.js,
  // зеркало не должно дублировать их в тему (этап 2).
  const telegramTurns = new Set();
  // Гейт на обрывы подписки: при падении всех watcher'ов одновременно лог
  // должен получить одну строку с числом повторов, а не по строке на сессию.
  const dropsGate = createNoiseGate({ windowMs: 5 * 60 * 1000, log });
  const counters = {
    started: 0, stopped: 0, mirrorSent: 0, mirrorFailed: 0, gaps: 0,
    // Строки плана, модели и цели, отправленные в тему (этап 3).
    notices: 0,
    imagesSent: 0, filesSent: 0,
    // reconnects — только повторный сбой подряд (подписка действительно рвалась);
    // wsDrops — каждый обрыв, включая одиночный, который закрылся переподпиской.
    reconnects: 0, wsDrops: 0,
    mirrorLagSum: 0, mirrorLagCount: 0, mirrorLagMax: 0, mirrorLagLast: 0,
  };

  function targetsOf(st) { return [...st.targets]; }

  async function sendToTargets(st, text) {
    for (const key of targetsOf(st)) {
      const { chatId, threadId } = parseKey(key);
      try { await sendImpl(chatId, threadId, text, false); } catch (e) { log.error('watcher notice:', e.message); }
    }
  }

  /**
   * Зеркалить событие в цели. kind: 'user' — реплика из веба, 'assistant' — ответ агента.
   * Свой промпт (ходя из Telegram) включает подавление ответов, чтобы tasks.js не дублировал.
   */
  /**
   * Собрать результаты `present` за ход: в вебе это карточки файлов,
   * в теме — кнопки «📎 имя» тем же сообщением после turn/end.
   */
  function collectPresent(st, data) {
    try {
      const args = typeof data.arguments === 'string' ? JSON.parse(data.arguments) : data.arguments;
      const files = Array.isArray(args && args.files) ? args.files : [];
      st.presentFiles = st.presentFiles || [];
      for (const file of files) {
        if (!file || typeof file.path !== 'string') continue;
        if (st.presentFiles.some((item) => item.path === file.path)) continue;
        st.presentFiles.push({ path: file.path, description: file.description || '' });
      }
    } catch (e) { log.error('present parse:', e.message); }
  }

  async function flushPresent(st) {
    const files = st.presentFiles || [];
    if (!files.length) return;
    st.presentFiles = [];
    if (!st.targets.size) return;
    const rows = fileButtons(files.map((file) => file.path));
    if (!rows.length) return;
    const names = files.map((file) => file.path.split('/').pop()).slice(0, 3).join(', ');
    for (const key of targetsOf(st)) {
      const { chatId, threadId } = parseKey(key);
      try {
        await sendButtonsImpl(chatId, threadId, `📦 Результат: ${names}`, { inline_keyboard: rows });
        counters.filesSent += 1;
      } catch (e) { log.error('present flush:', e.message); }
    }
  }

  /**
   * Изображения из веб-сообщения — в тему: байты берём строго через
   * `session/attachment` (вложение сессии), а не с диска.
   */
  async function mirrorImages(st, ev, api) {
    const content = (ev.data && ev.data.content) || [];
    const images = content.filter((block) => block && block.type === 'image' && block.attachment
      && typeof block.attachment.attachmentId === 'string');
    if (!images.length || !st.targets.size) return;
    st.seenImages = st.seenImages || new Set();
    for (const block of images.slice(0, 3)) {
      const attachment = block.attachment;
      if (st.seenImages.has(attachment.attachmentId)) continue;
      st.seenImages.add(attachment.attachmentId);
      if (st.seenImages.size > 200) st.seenImages.delete(st.seenImages.values().next().value);
      try {
        const value = await api.call('session/attachment', { request: { sessionId: st.sessionId, attachment } });
        const data = value && value.data;
        if (!data) continue;
        for (const key of targetsOf(st)) {
          const { chatId, threadId } = parseKey(key);
          const ok = await sendImageImpl(chatId, threadId, data, attachment.mediaType, attachment.name || 'image');
          if (ok) counters.imagesSent += 1;
        }
        log.log('mirror image:', shortId(st.sessionId), attachment.mediaType, attachment.bytes || 0);
      } catch (e) { log.error('mirror image:', e.message); }
    }
  }

  async function mirror(st, ev, kind = 'user') {
    const part = messageText(ev.data);
    if (!part) return;
    if (kind === 'user' && wasOurPrompt(st.sessionId, part)) {
      st.suppressAssistant = true;
      return;
    }
    if (skipMirror(part)) return;
    if (kind === 'assistant' && st.suppressAssistant) return;
    // Новая реплика из веба начинает веб-ход: подавление с прошлого хода снимаем.
    if (kind === 'user') st.suppressAssistant = false;
    // Дедуп по id/seq: помним последние SEEN_LIMIT кадров. При переполнении
    // вытесняем самый старый id, а не очищаем всю историю — иначе после
    // очистки повторный кадр из догона снова создал бы сообщение в теме.
    const id = (ev.data && (ev.data.id || ev.data.messageId)) || ev.seq;
    if (id) {
      if (st.seen.has(id)) return;
      st.seen.add(id);
      if (st.seen.size > SEEN_LIMIT) st.seen.delete(st.seen.values().next().value);
    }
    if (!st.targets.size) return;
    const prefix = kind === 'assistant' ? '🤖 (веб) ' : '👤 (веб) ';
    log.log('mirror:', shortId(st.sessionId), prefix.trim(), String(part).slice(0, 60));
    // Индекс сообщений: явные хэштеги того, что бот видел в вебе (без чтения истории).
    for (const key of targetsOf(st)) {
      const { chatId, threadId } = parseKey(key);
      try {
        indexTagsImpl({
          chatId, threadId, messageId: id || ev.seq, sessionId: st.sessionId,
          ts: Number(ev.time) || now(), text: part, source: 'web',
        });
        require('./tags').noteSource(chatId, threadId, 'web');
      } catch (e) { log.error('tag-index:', e.message); }
    }
    for (const key of targetsOf(st)) {
      const { chatId, threadId } = parseKey(key);
      const result = await deliverWithRetry({
        send: sendImpl, chatId, threadId, text: prefix + String(part).slice(0, 3000), delay, log,
      });
      if (result && result.ok === false) {
        counters.mirrorFailed += 1;
        st.sendFailures += 1;
        log.error('mirror: не доставлено', key, result.error || result.description || 'send failed');
        if (st.sendFailures === 1) {
          try {
            await notifyGeneral(`⚠️ Зеркало в теме ${key} не доставляется: ${result.error || result.description || 'ошибка Telegram'}. Сообщения из веба могут теряться.`);
          } catch (e) { log.error('mirror: общее уведомление:', e.message); }
        }
      } else {
        counters.mirrorSent += 1;
        // Задержка доставки: от события в DSH до успешной отправки в Telegram.
        const evTime = Number(ev.time) || 0;
        if (evTime) {
          const lag = Math.max(0, Date.now() - evTime);
          counters.mirrorLagSum += lag;
          counters.mirrorLagCount += 1;
          counters.mirrorLagLast = lag;
          if (lag > counters.mirrorLagMax) counters.mirrorLagMax = lag;
        }
        st.sendFailures = 0;
        rememberSeq(st.sessionId, ev.seq);
      }
    }
  }

  /** Догнать события, пропущенные между lastSeq и snapshot cursor (B11). */
  async function catchUp(st, api, from, to) {
    counters.gaps += 1;
    try {
      // `session/page` отдаёт окно назад от `throughSeq` и говорит `hasMore`,
      // если старше есть ещё. Раньше был один запрос на 200 сообщений, и простой
      // дольше окна терялся молча (долг этапа 5). Теперь идём страницами до `from`.
      const all = await collectGap(api, st.sessionId, from, to);
      const messages = all.filter((ev) => ev.type === 'user/message' || ev.type === 'assistant/message');
      for (const ev of messages) await mirror(st, ev, ev.type === 'assistant/message' ? 'assistant' : 'user');
      // Из событий-новостей берём только последнее по каждому виду: промежуточные
      // состояния плана в тему не нужны, важно текущее (дедуп по содержимому).
      const latest = new Map();
      for (const ev of all) if (NOTICE_EVENTS.has(ev.type)) latest.set(ev.type, ev);
      for (const ev of [...latest.values()].sort((a, b) => Number(a.seq) - Number(b.seq))) dispatchNotice(st, ev);
      // Ходы и фоновые задания из дыры не переигрываем по одному — это история;
      // но и молчать нельзя (принцип «ничего не теряется молча»): одна сводка.
      const turns = all.filter((ev) => ev.type === 'turn/end');
      const failed = turns.filter((ev) => ev.data && ev.data.reason && ev.data.reason.kind !== 'completed');
      const jobs = all.filter((ev) => ev.type === 'job/settled');
      if (turns.length || jobs.length) {
        const parts = [];
        if (turns.length) parts.push(`ходов ${turns.length}${failed.length ? ` (с ошибкой или отменой ${failed.length})` : ''}`);
        if (jobs.length) parts.push(`фоновых заданий ${jobs.length}`);
        await sendToTargets(st, `🕓 Пока связи не было, прошло: ${parts.join(', ')}. Подробности — в вебе.`);
      }
      rememberSeq(st.sessionId, to);
      log.log('watcher: догнал', shortId(st.sessionId),
        `seq ${from}..${to}, сообщений: ${messages.length}, новостей: ${latest.size}, ходов: ${turns.length}`);
    } catch (e) {
      log.error('watcher: пропуск не восстановлен:', e.message);
      if (!st.gapNotified) {
        st.gapNotified = true;
        await sendToTargets(st, '⚠️ Связь с сессией прерывалась — часть сообщений из веба могла не дойти.');
      }
    }
  }
  /** События, которые становятся строкой-новостью в теме (общий список для follow и догона). */
  function dispatchNotice(st, ev) {
    if (ev.type === 'todo/write') { announcePlan(st, ev.data && ev.data.todos); return; }
    if (ev.type === 'model/selection') { announceModel(st, ev.data); return; }
    if (ev.type === 'goal/change') { announceGoal(st, ev.data); return; }
    if (ev.type === 'plan/mode') { announcePlanMode(st, ev.data); }
  }

  // --- План, модель и цель: строки в тему (этап 3 триплекса) ----------------
  // Состояние авто-поста живёт в watcher'е: «новость» — отличие от того,
  // что уже сказано в теме, а не само событие (при догоне события повторяются).
  function noticeState(st) {
    if (!st.notices) {
      st.notices = { todos: '', model: '', goal: '', planMode: '', lastPlanAt: 0, pending: '', timer: null };
    }
    return st.notices;
  }

  async function sendNotice(st, text) {
    if (!text || !st.targets.size) return 0;
    let sent = 0;
    for (const key of targetsOf(st)) {
      const { chatId, threadId } = parseKey(key);
      try { await sendImpl(chatId, threadId, text, false); sent += 1; }
      catch (e) { log.error('notice:', e.message); }
    }
    if (sent) counters.notices += 1;
    return sent;
  }

  /** Строка плана в тему: сразу либо склеенно — не чаще planGapMs, с последним состоянием. */
  function postPlanNotice(st, text) {
    const n = noticeState(st);
    n.pending = text;
    if (n.timer) return null;
    const wait = planGapMs - (now() - n.lastPlanAt);
    if (wait <= 0) {
      n.pending = '';
      n.lastPlanAt = now();
      return sendNotice(st, text).catch((e) => log.error('notice plan:', e.message));
    }
    n.timer = schedule(wait, () => {
      n.timer = null;
      const body = n.pending;
      n.pending = '';
      n.lastPlanAt = now();
      // Тему могли отвязать или архивнуть за время склейки: в мёртвую цель не пишем.
      if (!body || !st.running || !st.targets.size) return;
      void sendNotice(st, body).catch((e) => log.error('notice plan:', e.message));
    });
    return null;
  }

  /** `todo/write`: короткая сводка плана, без повторов одинакового содержимого. */
  function announcePlan(st, todos) {
    const n = noticeState(st);
    const key = plan.todoKey(todos);
    if (key === n.todos) return;
    n.todos = key;
    const text = plan.todoSummary(todos);
    if (!text) return;                    // план снят — это не новость для темы
    void postPlanNotice(st, text);
  }

  /** `model/selection`: строка о модели; смена из Telegram не дублируется. */
  function announceModel(st, selection) {
    const n = noticeState(st);
    const text = plan.modelLine(selection);
    if (text === n.model) return;
    n.model = text;
    if (!text) return;
    if ((modelSilence.get(st.sessionId) || 0) > now()) {
      log.log('notice: модель меняли из Telegram — строку не дублирую', shortId(st.sessionId));
      return;
    }
    void sendNotice(st, text);
  }

  /** `goal/change`: одна строка на смену цели. */
  function announceGoal(st, change) {
    const n = noticeState(st);
    const goal = change && change.goal ? change.goal : null;
    const key = change && change.operation ? [change.operation, goal && goal.id, goal && goal.revision].filter(Boolean).join(':') : '';
    if (key && key === n.goal) return;
    n.goal = key;
    const text = plan.goalLine(change);
    if (!text) return;
    void sendNotice(st, text);
  }

  /** `plan/mode`: короткая строка только при смене режима (первый снимок — не новость). */
  function announcePlanMode(st, data) {
    const active = Boolean(data && data.active);
    const n = noticeState(st);
    const key = active ? 'on' : 'off';
    if (key === n.planMode) return;
    const first = !n.planMode;
    n.planMode = key;
    // Выключенный режим — состояние по умолчанию: первый такой снимок не новость,
    // а первый «включён» после (ре)старта терять нельзя — это и есть смена (§5.6).
    if (first && !active) return;
    void sendNotice(st, plan.planModeChangeLine(active));
  }

  /** Заглушить строку о модели: смену только что сделали командой /model. */
  function muteModelNotice(sessionId, ms = MODEL_NOTICE_SILENCE_MS) {
    if (!sessionId) return;
    modelSilence.set(sessionId, now() + ms);
    if (modelSilence.size > 500) modelSilence.delete(modelSilence.keys().next().value);
  }

  /** Конец веб-хода: класс А — ошибка/отмена, класс Б — завершение с превью (этап 4). */
  async function announceTurnEnd(st, ev, turn) {
    try {
      await notifyEventImpl({ sessionId: st.sessionId, ev, turn });
    } catch (e) { log.error('notice turn:', e.message); }
  }

  /** Фоновое задание (завершилось вне хода) — строка в тему сессии (этап 4). */
  async function announceBackgroundJob(st, ev) {
    try {
      await notifyEventImpl({ sessionId: st.sessionId, ev, turn: null });
    } catch (e) { log.error('notice job:', e.message); }
  }

  /**
   * Авто-теги события — в аудит тегов (кто — бот, откуда — журнал, когда — at).
   * eventSeq остаётся в записи: по нему в API видно, из какого события взят тег.
   */
  function recordAutoTags(st, ev) {
    if (!AUTO_TAG_EVENTS.has(ev.type)) return;
    try {
      const { eventTags } = require('./tags');
      const list = eventTags([ev]);
      if (!list.length) return;
      const first = targetsOf(st)[0];
      const at = first ? parseKey(first) : { chatId: 0, threadId: 0 };
      for (const item of list) {
        recordAutoTagsImpl({
          action: 'auto', tag: item.tag, target: 'topic',
          chatId: at.chatId, threadId: at.threadId, sessionId: st.sessionId,
          eventSeq: Number(ev.seq) || 0, source: 'journal', reason: ev.type,
        });
      }
    } catch (e) { log.error('tag-audit:', e.message); }
  }

  function handleFrame(st, api, frame) {
    if (!frame || typeof frame !== 'object') return;
    if (frame.type === 'snapshot') {
      const cursor = Number(frame.cursor) || 0;
      st.consecutiveErrors = 0;
      if (st.lastSeq === null) { st.lastSeq = cursor; return; }
      if (cursor > st.lastSeq) {
        const from = st.lastSeq;
        st.lastSeq = cursor;
        // Догоны строго по очереди: две дыры подряд не должны перемешать сообщения.
        const previous = st.catchUp || Promise.resolve();
        st.catchUp = previous.then(() => catchUp(st, api, from, cursor)).catch((e) => log.error('watcher catchUp:', e.message));
      } else if (cursor < st.lastSeq) {
        st.lastSeq = cursor;
      }
      return;
    }
    if (frame.type !== 'event') return;
    const ev = frame.event || {};
    const seq = Number(ev.seq) || 0;
    if (st.lastSeq === null) { st.lastSeq = seq; return; }
    if (seq <= st.lastSeq) return;
    st.lastSeq = seq;
    recordAutoTags(st, ev);
    if (ev.type === 'turn/start') { st.turn = { startedAt: Number(ev.time) || now(), steps: 0, lastAssistant: '' }; return; }
    if (ev.type === 'turn/end') {
      const turn = st.turn || null;
      const wasTelegramTurn = st.suppressAssistant;
      st.turn = null;
      st.suppressAssistant = false;
      void flushPresent(st);
      rememberSeq(st.sessionId, ev.seq);
      // Ход из Telegram уже отвечен в теме (tasks.js) — уведомление было бы повтором.
      if (!wasTelegramTurn) void announceTurnEnd(st, ev, turn);
      return;
    }
    if (ev.type === 'user/message') { void mirror(st, ev, 'user'); void mirrorImages(st, ev, api); return; }
    if (ev.type === 'assistant/message') {
      if (st.turn) {
        const text = messageText(ev.data);
        if (text) st.turn.lastAssistant = text.slice(-200);
      }
      void mirror(st, ev, 'assistant');
      return;
    }
    // План, модель, цель и режим плана — строкой в тему (этап 3 триплекса).
    if (NOTICE_EVENTS.has(ev.type)) { dispatchNotice(st, ev); return; }
    if (ev.type === 'tool/call' && ev.data) {
      if (st.turn) st.turn.steps += 1;
      if (ev.data.name === 'present') collectPresent(st, ev.data);
      return;
    }
    // Фоновое задание завершилось вне хода: внутри хода агент сам отчитается (этап 4).
    if (ev.type === 'job/settled' && !st.turn) { void announceBackgroundJob(st, ev); }
  }

  async function loop(st) {
    while (!st.abort.signal.aborted) {
      try {
        const api = await getApiImpl();
        // Подписка живёт весь ход; на реконнекте snapshot даёт курсор, по нему догоняем.
        await api.follow(api.address(st.sessionId), (frame) => handleFrame(st, api, frame), {
          signal: st.abort.signal,
          timeoutMs: FOLLOW_TIMEOUT_MS,
          request: { activate: true },
          // Переподписка удалась — серия сбоев закрыта: одна строка «восстановлена»
          // (второй watcher в том же окне уже ничего не напишет).
          onReady: () => {
            if (st.consecutiveErrors) {
              st.consecutiveErrors = 0;
              st.backoffMs = backoff[0];
            }
            dropsGate.recovered('watcher: подписка восстановлена');
          },
        });
      } catch (e) {
        if (st.abort.signal.aborted) break;
        // Таймаут потока — нормальный конец 30-минутной подписки: без счётчика,
        // ошибки в логе и backoff, сразу переподписываемся.
        if (isFollowTimeout(e)) {
          st.consecutiveErrors = 0;
          st.backoffMs = backoff[0];
          continue;
        }
        st.consecutiveErrors += 1;
        st.lastError = e.message;
        // Одиночный обрыв — `wsDrops`; реконнектом считаем только повторный сбой подряд,
        // иначе залп по всем подпискам раздувает /metrics и /health (находка 05.12).
        counters.wsDrops += 1;
        if (st.consecutiveErrors > 1) counters.reconnects += 1;
        dropsGate.fail('watcher: session/follow — ' + e.message + ' (' + shortId(st.sessionId) + ')');
        if (isGoneError(e) && st.consecutiveErrors === 1) {
          try { await onGone(st.sessionId, e); } catch (err) { log.error('watcher onGone:', err.message); }
        }
        if (st.consecutiveErrors >= maxErrors) {
          log.error('watcher: сдаюсь после', st.consecutiveErrors, 'ошибок', shortId(st.sessionId));
          break;
        }
        st.backoffMs = backoff[Math.min(st.consecutiveErrors - 1, backoff.length - 1)];
        await delay(st.backoffMs);
        continue;
      }
      if (st.abort.signal.aborted) break;
      await delay(RECONNECT_MS);
    }
    st.running = false;
    if (watchers.get(st.sessionId) === st) watchers.delete(st.sessionId);
    counters.stopped += 1;
  }

  /** Сохранённый курсор сессии: чтобы после рестарта догнать, а не начать с нуля. */
  function savedSeq(sessionId) {
    const seq = state.sync && state.sync[sessionId];
    return Number.isFinite(seq) && seq > 0 ? seq : null;
  }

  /** Запомнить курсор: пишем на границе хода, а не на каждом событии. */
  function rememberSeq(sessionId, seq) {
    if (!sessionId || !Number.isFinite(seq) || seq <= 0) return;
    state.sync = state.sync || {};
    if (state.sync[sessionId] === seq) return;
    state.sync[sessionId] = seq;
    save();
  }

  function start(sessionId) {
    if (!sessionId) return null;
    const existing = watchers.get(sessionId);
    if (existing) return existing;
    const st = {
      sessionId,
      abort: new AbortController(),
      targets: new Set(),
      // Курсор прошлого запуска: после рестарта моста догоняем то, что прошло без него (S10).
      lastSeq: savedSeq(sessionId),
      backoffMs: backoff[0],
      consecutiveErrors: 0,
      sendFailures: 0,
      suppressAssistant: telegramTurns.has(sessionId),
      // Текущий ход (turn/start → turn/end): из него берётся отчёт «ход завершён».
      turn: null,
      seen: new Set(),
      gapNotified: false,
      lastError: '',
      running: true,
      catchUp: null,
      done: null,
    };
    watchers.set(sessionId, st);
    counters.started += 1;
    st.done = loop(st).catch((e) => log.error('watcher loop:', e.message));
    return st;
  }

  /** Отметить ход из Telegram: его ответы отправляет tasks.js, зеркало молчит. */
  function setTelegramTurn(sessionId, active) {
    if (!sessionId) return;
    if (active) {
      telegramTurns.add(sessionId);
      const st = watchers.get(sessionId);
      if (st) st.suppressAssistant = true;
      return;
    }
    // Снятие — только для будущих watcher'ов: текущий снимает подавление по turn/end,
    // иначе ответ из веба, пришедший сразу после конца хода, мог бы потеряться.
    telegramTurns.delete(sessionId);
  }

  function addTarget(sessionId, chatId, threadId) {
    if (!sessionId) return null;
    const key = keyOf(chatId, threadId);
    const st = watchers.get(sessionId) || start(sessionId);
    st.targets.add(key);
    return st;
  }

  function removeTarget(sessionId, chatId, threadId) {
    const st = watchers.get(sessionId);
    if (!st) return false;
    const removed = st.targets.delete(keyOf(chatId, threadId));
    if (!st.targets.size) stop(sessionId);
    return removed;
  }

  function stop(sessionId) {
    const st = watchers.get(sessionId);
    if (!st) return false;
    try { st.abort.abort(); } catch {}
    st.running = false;
    if (watchers.get(sessionId) === st) watchers.delete(sessionId);
    counters.stopped += 1;
    return true;
  }

  /**
   * Привести watcher'ы к состоянию bindings: активные цели добавлены, лишние сняты,
   * watcher без целей остановлен. Единственная точка синхронизации (B1, B4, B7).
   */
  function sync() {
    const desired = new Map();
    for (const b of list()) {
      if (b.status !== 'active' || !b.sessionId) continue;
      if (!desired.has(b.sessionId)) desired.set(b.sessionId, new Set());
      desired.get(b.sessionId).add(b.key);
    }
    for (const [sessionId, st] of [...watchers]) {
      const want = desired.get(sessionId);
      if (!want) { stop(sessionId); continue; }
      for (const key of [...st.targets]) if (!want.has(key)) st.targets.delete(key);
      for (const key of want) st.targets.add(key);
      if (!st.targets.size) stop(sessionId);
    }
    for (const [sessionId, keys] of desired) {
      if (!keys.size) continue;
      const st = watchers.get(sessionId) || start(sessionId);
      for (const key of keys) st.targets.add(key);
    }
    return { watchers: watchers.size, targets: [...watchers.values()].reduce((n, st) => n + st.targets.size, 0) };
  }

  function startWatchers() { return sync(); }

  function stopAll() {
    for (const sessionId of [...watchers.keys()]) stop(sessionId);
  }

  function size() { return watchers.size; }

  function stats() {
    return {
      watchers: watchers.size,
      targets: [...watchers.values()].reduce((n, st) => n + st.targets.size, 0),
      ...counters,
    };
  }

  function debugState(sessionId) { return watchers.get(sessionId) || null; }

  return {
    createWatchers, start, addTarget, removeTarget, setTelegramTurn, stop, stopAll, sync, startWatchers,
    ensureWatcher: addTarget, size, stats, debugState, muteModelNotice,
    targetsFor: (sessionId) => (watchers.get(sessionId) ? [...watchers.get(sessionId).targets] : activeTargets(sessionId)),
  };
}

const manager = createWatchers();

module.exports = { ...manager, createWatchers, retryAfterSeconds, deliverWithRetry, collectGap };
