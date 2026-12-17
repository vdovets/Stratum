/**
 * @file src/main.js
 * @role Точка сборки: проверка конфига, уведомление о прерванных задачах, запуск поллера и фоновых циклов.
 * @exports execute, handleMessage, handleCallback, handleCommand, state, runViaApi, runAgent, apiStops,
 *          answerPendingQuestion, transcribeVoice (только при BRIDGE_NO_START=1, для тестов)
 * @uses все модули
 * @invariants Один поллер на процесс; необработанные ошибки логируются и не роняют бота.
 *
 * Поток запуска: config → store → telegram → фоновые циклы → поллер.
 * Остановка: контейнер получает SIGTERM, state уже сохранён после каждой пачки апдейтов.
 */
const { TOKEN, ALLOWED, ALLOWED_USERS, MAX_PARALLEL, TRANSPORT, TOPIC_ALIASES, GROUP_ID } = require('./config');
const { state, save } = require('./store');
const { send } = require('./lib/telegram');
const { registerServiceThread } = require('./lib/topics');
const { startReminderLoop } = require('./features/reminders');
const { startBackupReports } = require('./features/backup');
const { startAutoSync } = require('./features/sessions');
const { startWatchers } = require('./features/watchers');
const bindingModel = require('./features/bindings');
const { reconcileOnce, startReconcileLoop } = require('./features/reconcile');
const { ensureGeneralBinding } = require('./features/general');
const groups = require('./features/groups');
const telegramTools = require('./features/telegram-tools');
const { defaultDashboard: dashboard } = require('./features/dashboard');
const { startAlertServer } = require('./features/approvals');
const { getApi } = require('./dsh/client');
const { restorePendingInputs } = require('./features/restore');
const { poll, setBotCommands } = require('./poll');
const { execute } = require('./tasks');
const { handleMessage, handleCallback, answerPendingQuestion } = require('./handlers');
const { handleCommand } = require('./commands');
const { runViaApi, apiStops } = require('./dsh/transport-api');
const { runAgent } = require('./dsh/transport-headless');
const { transcribeVoice } = require('./lib/media');

if (!TOKEN) { console.error('TELEGRAM_BOT_TOKEN is required'); process.exit(1); }

console.log('tgbridge: started, allowed:', ALLOWED.join(','), 'users:', ALLOWED_USERS.join(','),
  'parallel:', MAX_PARALLEL, 'transport:', TRANSPORT);

// Если предыдущий процесс упал посреди задачи — сказать об этом в тему.
(async () => {
  const inflight = state.inflight || {};
  for (const [key, text] of Object.entries(inflight)) {
    const [chatId, threadId] = key.split(':');
    try {
      await send(Number(chatId), Number(threadId) || 0,
        `⚠️ Бот перезапускался во время задачи «${String(text).slice(0, 120)}». Если ответа не было — повторите.`, false);
    } catch (e) { console.error('inflight notice:', e.message); }
  }
  if (Object.keys(inflight).length) { state.inflight = {}; save(); }
})();

// Любая необработанная ошибка логируется и не убивает бота:
// один сбой потока не должен останавливать все темы.
process.on('unhandledRejection', (err) => {
  console.error('unhandledRejection:', err && err.stack ? err.stack.split('\n')[0] : err);
});
process.on('uncaughtException', (err) => {
  console.error('uncaughtException:', err && err.message ? err.message : err);
});

// BRIDGE_NO_START=1 — не поднимать поллер (для тестов транспорта).
const NO_START = process.env.BRIDGE_NO_START === '1';

// Миграция state.threads → state.bindings до первого чтения привязок.
const moved = bindingModel.migrate();
if (moved) console.log('bindings: миграция со старых threads, записей:', moved);

// Пустой TOPIC_ALIASES — не мелочь: защита «Входящих» и адресация target по имени
// тогда выключены целиком (12.12 ключ потерялся в /run/secrets/bridge.env молча,
// и служебная тема снова стала сессией). Говорим громко и на каждой старте.
if (!TOPIC_ALIASES || TOPIC_ALIASES.size === 0) {
  console.warn('TOPIC_ALIASES пуст: защита служебных тем по потоку-адресату ВЫКЛЮЧЕНА,'
    + ' адресация target по имени не работает. Ключ живёт в /run/secrets/bridge.env.');
}

// Тема «Алерты» создана самим ботом и её id лежит в состоянии: защищаем по потоку,
// а не по имени — имя человек вправе сменить, и тогда имя-защита пропадёт
// (долг P2 12.12).
if (state.alertsThread && registerServiceThread(TOPIC_ALIASES, 'alerts', GROUP_ID, state.alertsThread)) {
  console.log('alerts: поток', state.alertsThread, 'защищён как служебная тема');
}

// Алиас адресата, указывающий на поток живой темы, отнял бы у неё ход: такие
// сообщения считаются служебными (1.23.2). Ошибка в конфиге должна быть видна сразу.
for (const [name, target] of TOPIC_ALIASES || []) {
  const rec = bindingModel.get(target.chatId, target.threadId);
  if (rec && rec.sessionId) {
    console.warn(`TOPIC_ALIASES: «${name}» указывает на поток ${target.threadId}, привязанный к сессии`
      + ` «${rec.title || rec.sessionId}» — сообщения в нём будут считаться служебными`);
  }
}

// Чаты из GROUPS допускаются до старта поллера (один разбор — в groups.js).
const groupChats = groups.applyGroupsToAllowed();
if (groupChats) console.log('groups: допущено чатов —', groupChats);

// Проекция групп (GROUPS): источник истины — конфиг, state нужен отладке и порталу.
const groupRows = groups.syncGroupsState();
if (groupRows) console.log('groups: в конфиге', groups.GROUPS.length, 'групп(ы), записей в state —', groupRows);

setBotCommands();
startReminderLoop();
startBackupReports();
startAutoSync();

// Старт: сначала сверка с живыми сессиями, потом watcher'ы.
// Если API недоступен — watcher'ы всё равно поднимаем по сохранённому state.
(async () => {
  if (!NO_START) {
    try {
      const summary = await reconcileOnce();
      console.log('reconcile: проверено', summary.checked, 'active', summary.active, 'stale', summary.stale,
        'переименовано', summary.renamed, 'удалено тем', summary.dropped);
    } catch (e) { console.error('reconcile: старт:', e.message); }
    // #General (threadId 0) — постоянная сессия темы без message_thread_id:
    // без записи chat:0 сообщения General жили вне модели привязок
    // (docs/tz-general-topic.md). Привязка идемпотентна: есть запись — молчим.
    try { await ensureGeneralBinding(); } catch (e) { console.error('general: старт:', e.message); }
    // Меню-кнопка (задание 5): по умолчанию выключена — там меню команд.
    try { await telegramTools.ensureMenuButton(); } catch (e) { console.error('menu button:', e.message); }
    // General-дашборд: обновляем существующее закреплённое сообщение (если есть) и
    // держим цикл 5 минут — владелец в General не пишет, экран живёт сам.
    try { await dashboard.ensureOnStart(); } catch (e) { console.error('dashboard: старт:', e.message); }
    dashboard.startLoop();
    try { await require("./features/waiting").defaultWaiting.refresh(); } catch (e) { console.error("waiting: старт:", e.message); }
    // Карточки вопросов и подтверждений живут в памяти: после рестарта моста
    // ход может ждать человека, не подавая признаков — говорим об этом в тему.
    try {
      const api = await getApi();
      const restored = await restorePendingInputs({ api, send, log: console });
      if (restored.told) console.log('restore: ждущих ходов', restored.waiting, 'сказал в темы', restored.told);
    } catch (e) { console.error('restore: старт:', e.message); }
    startReconcileLoop();
  }
  startWatchers();
})();

if (process.env.BRIDGE_NO_START === '1') {
  module.exports = {
    execute, handleMessage, handleCallback, handleCommand, state, runViaApi, runAgent,
    apiStops, answerPendingQuestion, transcribeVoice,
  };
} else {
  startAlertServer();
  require('./features/inventory-api').startScheduler();
  poll();
  // Служебные темы проверяем при старте и раз в сутки: удалённая тема алертов
  // иначе пропадает молча — бот пишет в никуда, а /health остаётся зелёным.
  const { checkServiceTopics, serviceTopicItems } = require('./features/service-topics');
  const { tg } = require('./lib/telegram');
  const checkTopics = () => checkServiceTopics({
    chatId: require('./config').GROUP_ID,
    items: serviceTopicItems({ state, aliases: require('./config').TOPIC_ALIASES }),
    tg,
    state,
    save,
  }).then(async (r) => {
    if (r.restored.length) {
      const list = r.restored.map((x) => x.name + ' (#' + x.threadId + ')').join(', ');
      console.log('service-topics: восстановлены', list);
      // Человек должен узнать, что тема пропадала: пишем в алерты.
      try { await require('./features/alerts').postAlert('🛠 Служебная тема была удалена и создана заново: ' + list); }
      catch (e) { console.error('service-topics: уведомление:', e.message); }
    }
    if (r.missing.length) console.error('service-topics: проблемы', JSON.stringify(r.missing));
    if (r.rateLimited) console.error('service-topics: Telegram ответил 429 — проверка остановлена');
  }).catch((e) => console.error('service-topics:', e.message));
  setTimeout(checkTopics, 60 * 1000);
  setInterval(checkTopics, 24 * 60 * 60 * 1000).unref();
}
