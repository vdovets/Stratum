/**
 * @file src/features/approvals.js
 * @role Подтверждения DSH в Telegram, тема «Алерты» и HTTP-приёмник алертов, подтверждений и вопросов.
 * @exports ensureAlertsTopic, postAlert, pendingApprovals, askApprovalViaTelegram, startAlertServer, routeRequest, health, syncState
 * @uses telegram, store, bindings, client, config, runtime, questions, notifications, watchers, alerts
 * @invariants Нет активной темы — подтверждение и вопрос отвечают unavailable, решает веб.
 */
const http = require('http');
const { tg, send } = require('../lib/telegram');
const { state, save } = require('../store');
const bindingModel = require('./bindings');
const { apiBase } = require('../dsh/client');
const config = require('../config');
const { ALERT_TOKEN, TRANSPORT, MAX_PARALLEL, TOPIC_ALIASES } = config;
const { counters, queue: botQueue } = require('../runtime');
const metrics = require('./metrics');
const { version } = require('../../package.json');
const questions = require('./questions');
const notifications = require('./notifications');
// Тема «Алерты» живёт в своём модуле: её же зовут уведомления, а цикла быть не должно.
const { ensureAlertsTopic, postAlert } = require('./alerts');
// «Человек здесь»: отметку шлёт хост-плагин push, мост только помнит её.
const presence = require('./presence');
// Карточка живёт в теме сессии; о ней же говорит одна строка в General.
const topicNotice = require('./topic-notice');

// Подтверждения DSH, пересланные плагином в бот.
const pendingApprovals = new Map(); // id -> { resolve, timer, chatId, threadId, msgId, sessionId, toolName, reason }

/** Открытые подтверждения для сводки «Ждут ответа» (без сети). */
function pendingList() {
  return [...pendingApprovals.values()].map((p) => ({
    sessionId: p.sessionId || '', toolName: p.toolName || '', reason: p.reason || '',
    chatId: p.chatId, threadId: p.threadId, messageId: p.msgId || 0,
    title: (bindingModel.list().find((b) => b.sessionId === p.sessionId && b.status === 'active') || {}).title || '',
  }));
}

/**
 * Карточка подтверждения в теме. Ждёт ответа человека в TG или в вебе:
 * закрытие соединения (ответили в вебе) гасит карточку и возвращает unavailable.
 * @param {{sessionId?:string, toolName?:string, reason?:string, race?:boolean}} reqBody
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<'allowed-once'|'rejected'|'unavailable'>}
 */
async function askApprovalViaTelegram(reqBody, options = {}) {
  const { sessionId, toolName, reason } = reqBody || {};
  // Адресат — решение владельца 13.12: сначала активная тема этой сессии
  // (вопрос рядом с разговором), иначе — служебная тема «Алерты» с явной
  // меткой сессии: без запасного пути веб-сессия не смогла бы разрешить ничего.
  const entry = bindingModel.list().find((b) => b.sessionId === sessionId && b.status === 'active');
  let chatId = entry && entry.chatId ? entry.chatId : null;
  let threadId = entry && entry.threadId ? entry.threadId : null;
  let bound = Boolean(chatId);
  if (!chatId) {
    const fallback = await ensureAlertsTopic();
    if (!fallback || !config.GROUP_ID) return 'unavailable';
    chatId = config.GROUP_ID;
    threadId = fallback;
    bound = false;
  }
  const id = Math.random().toString(36).slice(2, 10);
  const text = [
    '🔐 Агент просит разрешение',
    // В служебной теме без метки непонятно, кто спрашивает: сессия названа явно.
    bound ? '' : 'Сессия: ' + String(sessionId || '?').slice(0, 40) + (entry && entry.title ? ' · ' + entry.title : ''),
    bound ? '' : '(у сессии нет темы — ответьте здесь, решение применится к ней)',
    toolName ? 'Инструмент: ' + toolName : '',
    reason ? 'Причина: ' + String(reason).slice(0, 500) : '',
    '',
    'Разрешить это действие?',
  ].filter(Boolean).join('\n');
  const sent = await tg('sendMessage', {
    chat_id: chatId,
    message_thread_id: threadId || undefined,
    text,
    reply_markup: { inline_keyboard: [[
      { text: '✅ Разрешить', callback_data: 'ap:allow:' + id },
      { text: '⛔ Отклонить', callback_data: 'ap:deny:' + id },
    ]] },
    disable_web_page_preview: true,
  });
  const msgId = sent.ok && sent.result ? sent.result.message_id : null;
  try { require('./waiting').defaultWaiting.refresh().catch(() => {}); } catch {}
  if (msgId) {
    topicNotice.postCardNotice({
      chatId, threadId,
      text: `🔔 Подтверждение ждёт ответа в теме «${(entry && entry.title) || (bound ? '#' + threadId : 'Алерты')}».`,
      messageId: msgId,
    }).catch((e) => console.error('approval notice:', e.message));
  }
  return await new Promise((resolve) => {
    const signal = options.signal;
    const edit = (label) => {
      if (msgId) {
        tg('editMessageText', {
          chat_id: chatId, message_id: msgId,
          text: text + '\n\n' + label, reply_markup: { inline_keyboard: [] },
        }).catch(() => {});
      }
    };
    const finish = (outcome, label) => {
      clearTimeout(timer);
      pendingApprovals.delete(id);
      try { require('./waiting').defaultWaiting.refresh().catch(() => {}); } catch {}
      if (signal) signal.removeEventListener('abort', onAbort);
      edit(label);
      resolve(outcome);
    };
    const onAbort = () => finish('unavailable', '⚠️ Решение принято в вебе — подтверждение снято.');
    const timer = setTimeout(() => {
      finish('unavailable', '⏳ Время вышло — передал решение в веб.');
    }, 15 * 60 * 1000);
    if (signal) {
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    pendingApprovals.set(id, { resolve: (outcome, label) => finish(outcome, label), chatId, threadId, msgId, sessionId, toolName: toolName || '', reason: reason || '' });
  });
}

/** Состояние моста для /health и монитора Kuma. */
/**
 * Привязки «тема ↔ сессия» для реестра: только факты, без секретов.
 * stale и orphan тоже отдаём — с полем status, пусть решает потребитель.
 */
function topicsList() {
  const bindings = require('./bindings');
  const rows = bindings.list ? bindings.list() : [];
  return {
    ok: true,
    version,
    count: rows.length,
    topics: rows.map((rec) => ({
      chatId: Number(rec.chatId),
      threadId: Number(rec.threadId) || 0,
      sessionId: rec.sessionId || '',
      topicName: rec.topicName || '',
      title: rec.title || '',
      status: rec.status || 'active',
      primary: !!rec.primary,
    })),
  };
}

function health() {
  const m = metrics.snapshot();
  return {
    ok: true,
    version,
    transport: TRANSPORT,
    apiBase: apiBase(),
    uptimeSec: Math.round(process.uptime()),
    active: counters.active,
    queued: botQueue.length,
    parallelLimit: MAX_PARALLEL,
    // Метрики этапа 2: доставка зеркала, реконнекты, stale-привязки.
    mirror: {
      delivered: m.mirror.delivered,
      failed: m.mirror.failed,
      lagAvgMs: m.mirror.lag.avgMs,
      lagMaxMs: m.mirror.lag.maxMs,
    },
    reconnects: m.watchers.reconnects,
    // Обрывы подписки: одиночные не считаются реконнектом, но видны отдельно.
    wsDrops: m.watchers.wsDrops,
    stale: m.bindings.stale,
    // Подтверждения, которые сейчас ждут ответа в темах.
    approvals: { open: pendingApprovals.size },
    // Вопросы агента, которые ждут ответа в темах: видно, что бот не «завис».
    questions: questions.questionStats(),
    // Уведомления шины (этап 4): доставлено, пропущено дублей, ошибок доставки.
    notifications: notifications.stats(),
    // Видима ли вкладка сейчас: пока да, уведомления в тему молчат (ТЗ §5.8).
    visibility: presence.status(),
    // Догон и курсор (этап 5): по каждому активному теме видно, на каком seq она стоит.
    // Если у двух тем один sessionId (алиас), курсор один и тот же.
    sync: syncState(),
    // Служебные темы (1.23.3): сколько адресатов из TOPIC_ALIASES видит мост.
    // Пусто — защита по потоку выключена; 12.12 ключ потерялся в конфиге молча,
    // и «Входящие» снова стала сессией. Теперь это видно без чтения логов.
    serviceTopics: { aliases: TOPIC_ALIASES ? TOPIC_ALIASES.size : 0 },
  };
}

/**
 * `sync.lastSeq` по активным темам: тема → последний обработанный seq сессии.
 * Нужно, чтобы видеть лаг догона и "молчит ли тема на самом деле".
 */
function syncState({ rows, stateOf } = {}) {
  const list = typeof rows === 'function' ? rows() : (rows || bindingModel.list());
  const read = typeof stateOf === 'function' ? stateOf : (sid) => require('./watchers').debugState(sid);
  const lastSeq = {};
  const missing = [];
  for (const b of list) {
    if (b.status !== 'active' || !b.sessionId) continue;
    const key = `${b.chatId}:${Number(b.threadId) || 0}`;
    const st = read(b.sessionId);
    // Тема без живого watcher'а — тоже факт: её видно в missing, а не тишиной в счётчике.
    if (!st || st.lastSeq === null || st.lastSeq === undefined) { missing.push(key); continue; }
    lastSeq[key] = st.lastSeq;
  }
  return { topics: Object.keys(lastSeq).length + missing.length, lastSeq, missing };
}

/**
 * Маршрутизация приёмника :8098. Вынесена из сервера, чтобы маршруты
 * проверялись тестом без открытия порта.
 */
function routeRequest(req, res) {
  if (String(req.url || '').startsWith('/inventory')) {
    require('./inventory-api').handle(req, res);
    return;
  }
  // Выключатели скриптов для портала: состояние и переключение (только свой Origin).
  if (String(req.url || '').startsWith('/scripts')) {
    require('./scripts-api').handle(req, res);
    return;
  }
  // Теги (задание 2): свои маршруты под /tags*, со своим токеном, CORS и лимитом.
  // Отдельный модуль, чтобы приёмник алертов не знал про магазин тегов.
  if (String(req.url || '').startsWith('/tags')) {
    require('./tags-api').handle(req, res);
    return;
  }
  if (req.method === 'GET' && req.url.startsWith('/registry.json')) {
    // Снимок реестра для витрин вне Telegram (вкладка в вебе/PWA): тот же
    // файл, что читает /registry, но машинным JSON и без разметки.
    require('./registry-json').handle(req, res);
    return;
  }
  if (req.method === 'GET' && req.url.startsWith('/topics.json')) {
    // Живой источник для реестра тем: привязки лежат в памяти моста, поэтому
    // ответ всегда «сейчас», без копий состояния и без ssh.
    try {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(topicsList()));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }
  if (req.method === 'GET' && req.url.startsWith('/health')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(health()));
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/question')) {
      // Вопрос ask_user_question от плагина @stratum/question-telegram: соединение
      // висит, пока человек не ответит в теме (или пока не ответит веб).
      questions.handleQuestionRequest(req, res);
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/visibility')) {
      // Видимость вкладки от @stratum/push: {visible: true|false}. Короткий ответ,
      // никакого ожидания: клиент шлёт удар heartbeat раз в 30 с.
      require('../lib/http-json').readJson(req).then((payload) => {
        if (payload && payload.visible === false) presence.hidden();
        else presence.seen();
        const state = presence.status();
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, quiet: state.visible, windowSec: state.windowSec }));
      }).catch((error) => {
        if (res.writableEnded) return;
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: error.message || 'bad json' }));
      });
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/notify')) {
      // Системное уведомление от плагина или скрипта (этап 4): соединение не висит.
      notifications.handleNotifyRequest(req, res).catch((e) => {
        console.error('notify route:', e.message);
        if (!res.writableEnded) {
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end('{"ok":false}');
        }
      });
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/approval')) {
      // Токен обязателен, когда задан: иначе любой из 172.20.0.0/16 дёргает человека.
      if (config.APPROVAL_TOKEN && req.headers['x-approval-token'] !== config.APPROVAL_TOKEN) { res.writeHead(403); return res.end(); }
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', async () => {
        let payload = {};
        try { payload = JSON.parse(body); } catch {}
        let outcome = 'unavailable';
        console.log('approval-request:', payload.sessionId && payload.sessionId.slice(0, 16), payload.toolName);
        // Соединение живёт, пока человек не ответит. Закрытие (ответ в вебе)
        // означает: карточку в теме гасим, решение уже принято браузером.
        const gone = new AbortController();
        res.on('close', () => { if (!res.writableEnded) gone.abort(); });
        try { outcome = await askApprovalViaTelegram(payload, { signal: gone.signal }); }
        catch (e) { console.error('approval:', e.message); }
        res.writeHead(200, { 'content-type': 'application/json' });
        console.log('approval-outcome:', outcome);
        res.end(JSON.stringify({ outcome }));
      });
      return;
    }
    if (req.method !== 'POST' || !req.url.startsWith('/alert')) { res.writeHead(404); return res.end(); }
    if (ALERT_TOKEN && req.headers['x-alert-token'] !== ALERT_TOKEN) { res.writeHead(403); return res.end(); }
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      let text = body;
      try { const j = JSON.parse(body); text = j.msg || j.message || j.body || JSON.stringify(j); } catch {}
      try { await postAlert(text); } catch (e) { console.error('postAlert:', e.message); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
}

function startAlertServer() {
  const server = http.createServer((req, res) => routeRequest(req, res));
  server.listen(8098, '0.0.0.0', () => console.log('alerts endpoint on :8098'));
}

module.exports = { ensureAlertsTopic, postAlert, pendingApprovals, pendingList, askApprovalViaTelegram, startAlertServer, routeRequest, health, syncState, topicsList };
