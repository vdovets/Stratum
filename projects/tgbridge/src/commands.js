/**
 * @file src/commands.js
 * @role Обработчик слеш-команд: маршрутизация по имени команды и роли.
 * @exports handleCommand, handleTagCommand, showTopics, topicsViewFor, topicsRecords
 * @uses feature-модули, tasks, telegram, client, bindings, watchers, reconcile, tags
 * @invariants Проверка роли до выполнения; каждая ветка отвечает в тему, а не в General.
 */
const fs = require('fs');
const path = require('path');
const { getApi } = require('./dsh/client');
const { send, sendWith, tg, sendFile, openFile } = require('./lib/telegram');
const { messageText } = require('./lib/text');
const { parseFlags, KNOWN_FLAGS } = require('./lib/flags');
const { skipMirror } = require('./lib/mirror');
const { topicName } = require('./lib/areas');
const { sessionsKeyboard } = require('./lib/deeplink');
const { isProtectedTopicName, isServiceTopic, SERVICE_TOPIC_BIND_HINT } = require('./lib/topics');
const { state, save } = require('./store');
const { USER_ROLES, VIEWER_COMMANDS, MINIAPP, WORKDIR, PORTAINER_TOKEN_FILE, TOPIC_ALIASES } = require('./config');
const { helpText, menuKeyboard, helpKeyboard } = require('./ui');
const { allSessions, unmappedSessions, autoAreas, autoSyncView, autoSyncCatalog, autoSyncOnce } = require('./features/sessions');
const bindingModel = require('./features/bindings');
const { groupLabelOfChat } = require('./features/groups');
const telegramTools = require('./features/telegram-tools');
const { bindBackupTopic, clearBackupTopic } = require('./features/backup');
const watchers = require('./features/watchers');
const { reconcileOnce, summaryText } = require('./features/reconcile');
const { addReminder, listReminders } = require('./features/reminders');
const { statusText, serverText, usageText, modelText, setModelText, goalText, logsText,
  alertsText, certsText, agentState, exportSession, restartContainer, updateStack, searchesText,
  pluginsText, repoText, opsRun } = require('./features/ops');
const { planText } = require('./features/plan-source');
const tasks = require('./tasks');
const queue = require('./features/queue');
const metrics = require('./features/metrics');
const archiveSync = require('./features/archive-sync');
const topicsIndex = require('./features/topics-index');
const { defaultDashboard: dashboard } = require('./features/dashboard');
const { handleInbox } = require('./features/inbox');
const tagsModel = require('./features/tags');
const tagsView = require('./features/tags-view');
const registryIndex = require('./features/registry-index');
const notes = require('./features/notes');

function shortSessionId(id) { return String(id || '').replace(/^session-/, '').slice(0, 12); }

/**
 * Конфликт алиаса: тема уже привязана к другой сессии.
 * Автопривязка группы проекта заводит сессию в новой теме, поэтому `/open X --alias`
 * там молча перепривязывал тему (прогон Т-149). Возвращает запись темы или null.
 */
function aliasConflict(current, session) {
  if (!current || !current.sessionId || !session || !session.id) return null;
  if (String(current.sessionId) === String(session.id)) return null;
  return { sessionId: current.sessionId, title: current.title || shortSessionId(current.sessionId) };
}

/** Представление сессии из session/list: id, название, рабочая папка. */
function sessionView(session) {
  const pv = (session && session.projections && session.projections.values) || {};
  return {
    id: (session && session.sessionId) || '',
    title: String(pv.title || (session && session.title) || '').trim(),
    cwd: String((session && session.cwd) || pv.workingDirectory || ''),
  };
}

/**
 * Найти сессию по аргументу /open и /rebind (B9).
 * Порядок: точный id → точный короткий id → префикс короткого id → точное название → подстрока.
 * Несколько совпадений — status: 'ambiguous', угадывать нельзя.
 * @returns {{status:'ok'|'ambiguous'|'not-found'|'empty', session?:object, candidates?:object[]}}
 */
function resolveSession(items, needle) {
  const q = String(needle || '').trim();
  if (!q) return { status: 'empty' };
  const ql = q.toLowerCase();
  const views = (items || []).map(sessionView).filter((v) => v.id);
  let pool = views.filter((v) => v.id === q || v.id.toLowerCase() === ql);
  if (pool.length === 1) return { status: 'ok', session: pool[0] };
  pool = views.filter((v) => shortSessionId(v.id).toLowerCase() === ql);
  if (pool.length === 1) return { status: 'ok', session: pool[0] };
  pool = views.filter((v) => v.id.replace(/^session-/, '').toLowerCase().startsWith(ql));
  if (pool.length === 1) return { status: 'ok', session: pool[0] };
  const byTitle = views.filter((v) => v.title && v.title.toLowerCase() === ql);
  if (byTitle.length === 1) return { status: 'ok', session: byTitle[0] };
  const candidates = (pool.length > 1 ? pool : byTitle.length > 1 ? byTitle
    : views.filter((v) => v.title && v.title.toLowerCase().includes(ql)));
  if (candidates.length === 1) return { status: 'ok', session: candidates[0] };
  if (candidates.length > 1) return { status: 'ambiguous', candidates: candidates.slice(0, 8) };
  return { status: 'not-found' };
}

/** Привязать тему к сессии и сразу поднять watcher; тема переименовывается по сессии. */
async function bindSessionToTopic(chatId, threadId, session, { alias = false, move = true } = {}) {
  const key = bindingModel.keyOf(chatId, threadId);
  const before = bindingModel.getByKey(key);
  // Служебная тема («Входящие», адресат из TOPIC_ALIASES) не становится темой сессии:
  // отказ — единая точка для /open, /rebind и кнопок выбора (P2, 12.12).
  if (isServiceTopic(before, chatId, threadId, TOPIC_ALIASES)) {
    return { ok: false, error: 'protected', message: SERVICE_TOPIC_BIND_HINT };
  }
  const result = bindingModel.bind({
    chatId, threadId, sessionId: session.id,
    title: session.title || '', area: session.cwd || (before && before.area) || '',
    alias, move,
  });
  if (!result.ok) return result;
  watchers.sync();
  const area = session.cwd || (before && before.area) || WORKDIR;
  const name = topicName(area, session.title || (before && before.title) || 'сессия', session.id || (before && before.sessionId));
  const protectedTopic = isServiceTopic(before, chatId, threadId, TOPIC_ALIASES) || isProtectedTopicName(name);
  if (threadId && !protectedTopic) {
    const renamed = await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name });
    if (renamed.ok) bindingModel.touch(key, { topicName: name });
  }
  return { ...result, topicName: protectedTopic ? (before && before.topicName) || name : name, area };
}

/** Привязать по sessionId (кнопка выбора из /open). */
async function openSessionById(chatId, threadId, sessionId, flags = {}) {
  let items = [];
  try {
    const api = await getApi();
    items = (await api.listSessions()).items || [];
  } catch (e) { return { ok: false, error: 'api', message: e.message }; }
  const session = items.map(sessionView).find((v) => v.id === sessionId);
  if (!session) return { ok: false, error: 'not-found' };
  return bindSessionToTopic(chatId, threadId, session, flags);
}

/** Ответ на неоднозначный /open: список кнопок, без угадывания (B9). */
function ambiguousKeyboard(candidates) {
  return {
    inline_keyboard: candidates.map((c) => ([{
      text: `${(c.title || c.id).slice(0, 40)} (${shortSessionId(c.id)})`,
      callback_data: 'pick:' + c.id,
    }])),
  };
}

/**
 * Кнопки экрана /bindings: сверка, снятие привязок (включая stale), алиас,
 * перенос этой темы на сессию без темы. Действия — в handlers.js (`bd:*`).
 */
async function bindingsKeyboard(rows, currentKey, chatId) {
  const buttons = [[
    { text: '🗂 Все темы', callback_data: 'tp:menu' },
    { text: '🔄 Сверить', callback_data: 'bd:sync' },
  ]];
  const inactive = rows.filter((b) => b.status !== 'active' && b.key !== currentKey);
  if (inactive.length) {
    buttons.push(inactive.slice(0, 4).map((b) => ({
      text: '⛓ ' + (b.threadId ? '#' + b.threadId : 'General'),
      callback_data: 'bd:unbind:' + (b.threadId || 0),
    })));
  }
  if (rows.some((b) => b.key === currentKey)) {
    buttons.push([
      { text: '⛓ Отвязать эту тему', callback_data: 'bd:unbind-here' },
      { text: '🔗 Алиас', callback_data: 'bd:alias' },
    ]);
  }
  let free = [];
  try { free = await unmappedSessions(chatId, 3); } catch (e) { free = []; }
  for (const s of free) {
    buttons.push([{ text: '🔗 ' + String(s.title || 'сессия').slice(0, 24), callback_data: 'bd:to:' + s.sessionId }]);
  }
  return { inline_keyboard: buttons };
}

async function lookupSession(needle) {
  const api = await getApi();
  const list = await api.listSessions();
  return resolveSession(list.items || [], needle);
}

function topicsRecords(chatId) {
  return bindingModel.list().filter((b) => b.chatId === Number(chatId));
}

/**
 * Привязки всех групп с меткой группы: каталог /topics показывает темы всех
 * чатов (задание 4), а теги и дашборд остаются в своём чате (topicsRecords).
 */
function allTopicsRecords() {
  return bindingModel.list().map((rec) => ({
    ...rec,
    groupLabel: groupLabelOfChat(rec.chatId),
  }));
}

/**
 * Что человек вправе видеть в каталоге (T-209): владелец — темы всех групп,
 * viewer — только своего чата. Права на запись это не расширяет.
 * @param {number} chatId
 * @param {'owner'|'viewer'} role
 */
function visibleTopicsRecords(chatId, role) {
  return role === 'owner' ? allTopicsRecords() : topicsRecords(chatId);
}

/** Экран каталога по разобранному аргументу или callback — один рендер для команды и кнопок. */
function topicsViewFor(recs, parsed, chatId) {
  if (parsed.kind === 'menu' || parsed.kind === 'refresh') return topicsIndex.menuView(recs, { chatId });
  if (parsed.kind === 'areas') return topicsIndex.areasView(recs);
  if (parsed.kind === 'find') return topicsIndex.findView();
  if (parsed.kind === 'area') return topicsIndex.areaView(recs, { index: parsed.index, page: parsed.page, chatId });
  if (parsed.kind === 'here') return topicsIndex.listView(recs, { section: 'here', page: parsed.page, hereChatId: chatId, chatId });
  if (parsed.kind === 'section') return topicsIndex.listView(recs, { section: parsed.section, page: parsed.page, chatId });
  if (parsed.kind === 'search') return topicsIndex.searchView(recs, { query: parsed.query, chatId });
  return { kind: 'stale' };
}

/** General — это тема threadId 0 в группе: только там каталог закрепляется. */
function isGeneralChat(chatId, threadId) {
  return Number(chatId) < 0 && Number(threadId) === 0;
}

/** Закрепить меню каталога в General и запомнить сообщение (state.topicsPin). */
async function pinTopicsMenu(chatId, messageId) {
  const pin = await tg('pinChatMessage', { chat_id: chatId, message_id: messageId, disable_notification: true });
  if (!pin.ok) { console.error('topics: закрепить не удалось:', pin.description); return false; }
  state.topicsPin = { chatId: Number(chatId), messageId, pinnedAt: Date.now() };
  save();
  return true;
}

/**
 * Показать экран каталога: правкой прежнего сообщения (кнопки не плодят сообщений),
 * а если его удалили — новым сообщением и, в General, с закреплением.
 * @param {{kind:string, text:string, keyboard:object}} view
 * @param {{messageId?:number}} [options]
 * @returns {Promise<{ok:boolean, edited?:boolean, messageId?:number, error?:string}>}
 */
async function showTopics(chatId, threadId, view, options = {}) {
  if (options.messageId) {
    const res = await tg('editMessageText', {
      chat_id: chatId, message_id: options.messageId,
      text: view.text, reply_markup: view.keyboard, disable_web_page_preview: true,
    });
    if (res.ok || /message is not modified/i.test(String(res.description || ''))) return { ok: true, edited: true };
  }
  const sent = await tg('sendMessage', {
    chat_id: chatId, message_thread_id: threadId || undefined,
    text: view.text, reply_markup: view.keyboard, disable_web_page_preview: true,
  });
  if (!sent.ok) {
    console.error('topics: сообщение не отправлено:', sent.description);
    return { ok: false, error: sent.description };
  }
  const messageId = sent.result && sent.result.message_id;
  // Закрепляет только владелец: viewer каталог видит, но вид чата не меняет.
  if (options.pin !== false && isGeneralChat(chatId, threadId) && view.kind === 'menu') {
    await pinTopicsMenu(chatId, messageId);
  }
  return { ok: true, messageId };
}

/**
 * Ответ на команду /topics: всегда новое сообщение — человек ждёт ответ в чате,
 * а не молчаливую правку старого закреплённого меню. В General меню закрепляется:
 * прежнее закреплённое открепляется, чтобы не копились пины.
 * @param {{kind:string, text:string, keyboard:object}} view
 */
async function answerTopics(chatId, threadId, view, options = {}) {
  const sent = await tg('sendMessage', {
    chat_id: chatId, message_thread_id: threadId || undefined,
    text: view.text, reply_markup: view.keyboard, disable_web_page_preview: true,
  });
  if (!sent.ok) {
    console.error('topics: сообщение не отправлено:', sent.description);
    return { ok: false, error: sent.description };
  }
  const messageId = sent.result && sent.result.message_id;
  if (options.role === 'owner' && isGeneralChat(chatId, threadId) && view.kind === 'menu') {
    const previous = state.topicsPin && Number(state.topicsPin.chatId) === Number(chatId)
      ? Number(state.topicsPin.messageId) : 0;
    // Сначала закрепляем новое. Если закрепить не вышло, старое меню остаётся
    // закреплённым, а state.topicsPin не указывает на откреплённое сообщение.
    const pinned = await pinTopicsMenu(chatId, messageId);
    if (pinned && previous && previous !== messageId) {
      const un = await tg('unpinChatMessage', { chat_id: chatId, message_id: previous });
      if (!un.ok) console.error('topics: открепить прошлое меню:', un.description);
    }
  }
  return { ok: true, messageId };
}

/**
 * Может ли пользователь менять теги этой темы: владелец — всегда, остальные —
 * только с правом из state.tagAccess, выданным владельцем в этой теме.
 */
function canModifyTags(role, userId, chatId, threadId, action) {
  if (role === 'owner') return true;
  return action === 'untag'
    ? tagsModel.canUntag(chatId, threadId, userId)
    : tagsModel.canTag(chatId, threadId, userId);
}

/**
 * Команды тегов (`/tag`, `/untag`, `/tags`, `/tag_grant`, `/tag_revoke`, `/tag_access`).
 * Права: ставить/снимать — owner или grant в этой теме; выдавать grant — только owner.
 * @param {string} cmd
 * @param {string} arg
 * @param {number} chatId
 * @param {number} threadId
 * @param {'owner'|'viewer'} role
 * @param {string} [userId] кто написал: нужен для grant
 */
async function handleTagCommand(cmd, arg, chatId, threadId, role, userId = '') {
  const parts = String(arg || '').trim().split(/\s+/).filter(Boolean);
  const by = String(userId || '');
  const recs = topicsRecords(chatId);

  if (cmd === '/find') {
    // `/find #тег` — сразу страница тега (удобство), иначе — поиск по названиям
    // тем и сниппетам индекса; полный текст сообщений не читаем.
    const query = String(arg || '').trim();
    const asTag = query.replace(/^#+/, '');
    if (query.startsWith('#') && asTag) {
      const page = tagsView.tagPageView(recs, asTag, { chatId });
      return sendWith(chatId, threadId, page.text, page.keyboard);
    }
    const view = tagsView.findView(recs, { query, chatId });
    return sendWith(chatId, threadId, view.text, view.keyboard);
  }

  if (cmd === '/tags') {
    // Без аргумента: в General — облако с counts и кнопками, в теме — теги темы.
    if (!parts.length) {
      if (Number(threadId) === 0) {
        const cloud = tagsView.cloudView(recs, { chatId });
        return sendWith(chatId, threadId, cloud.text, cloud.keyboard);
      }
      const rec = bindingModel.get(chatId, threadId);
      if (!rec) return send(chatId, threadId, 'Это не тема бота — сначала /open.', true);
      return sendWith(chatId, threadId, tagsModel.topicTagsText(rec), tagsModel.topicTagsKeyboard(chatId, threadId, rec));
    }
    // Тег и необязательный фильтр (область или статус) — страница тега:
    // активные, архив и последние сообщения индекса со счётчиками и страницами.
    const parsed = tagsView.parseTagArg(parts.join(' '));
    if (!parsed.tag) {
      return send(chatId, threadId, `Не понял тег: ${parsed.error || 'пусто'}. Все теги: /tag list`, true);
    }
    const page = tagsView.tagPageView(recs, parsed.tag, { chatId, filter: parsed.filter });
    return sendWith(chatId, threadId, page.text, page.keyboard);
  }

  if (cmd === '/tag' && parts[0] && parts[0].toLowerCase() === 'list') {
    return send(chatId, threadId, tagsModel.registryText(recs), true);
  }

  if (cmd === '/tag_access') {
    if (role !== 'owner') return send(chatId, threadId, 'Кому выдано право — видит только владелец.', true);
    try { await tagsModel.refreshNames(); } catch {}
    const rows = tagsModel.grants().filter((g) => g.chatId === Number(chatId));
    return send(chatId, threadId, rows.length
      ? '🔑 Право ставить теги:\n' + rows.map((g) => `• ${g.threadId ? '#' + g.threadId : 'General'} — ${tagsModel.userLabel(g.userId)}`).join('\n') + '\nСвой id: /id.'
      : 'Право ставить теги никому не выдано — ставит только владелец.', true);
  }

  if (cmd === '/tag_grant' || cmd === '/tag_revoke') {
    if (role !== 'owner') return send(chatId, threadId, 'Выдавать право ставить теги может только владелец.', true);
    const id = parts[0] || '';
    // Имя для /tag_access: берём у Telegram один раз при выдаче, без падения.
    const name = cmd === '/tag_grant' ? await tagsModel.lookupName(id) : '';
    const res = cmd === '/tag_grant'
      ? tagsModel.grant(chatId, threadId, id, { by, name })
      : tagsModel.revoke(chatId, threadId, id, { by });
    return send(chatId, threadId, res.message, true);
  }

  const rec = bindingModel.get(chatId, threadId);
  if (!rec) return send(chatId, threadId, 'Это не тема бота — сначала /open.', true);

  if (!parts.length) {
    if (Number(threadId) === 0) return send(chatId, threadId, tagsModel.cloudText(recs), true);
    if (cmd === '/untag') return send(chatId, threadId, 'Формат: /untag <тег>. Что стоит — /tags.', true);
    return sendWith(chatId, threadId, tagsModel.topicTagsText(rec), tagsModel.topicTagsKeyboard(chatId, threadId, rec));
  }

  if (cmd === '/untag') {
    if (!canModifyTags(role, by, chatId, threadId, 'untag')) {
      return send(chatId, threadId, 'Снимать теги может владелец или тот, кому выдано право в этой теме (/tag_grant).', true);
    }
    const res = tagsModel.removeTag(chatId, threadId, parts[0], { by, source: 'tg', reason: 'command' });
    if (res.ok && res.removed) tagsModel.pruneRegistry(recs);
    return send(chatId, threadId, res.message, true);
  }

  if (!canModifyTags(role, by, chatId, threadId, 'tag')) {
    return send(chatId, threadId, 'Ставить теги может владелец или тот, кому выдано право в этой теме (/tag_grant).', true);
  }
  const res = tagsModel.addTags(chatId, threadId, parts, { by, source: 'tg', reason: 'command' });
  if (!res.ok) return send(chatId, threadId, res.message, true);
  // Частичный успех: тег поставлен, но про другой тег надо сказать честно.
  const note = res.errors.length
    ? '\n' + res.errors.map((e) => `#${e.tag} — ${e.error}`).join('; ')
    : '';
  const updated = bindingModel.get(chatId, threadId);
  return sendWith(chatId, threadId, res.message + note, tagsModel.topicTagsKeyboard(chatId, threadId, updated));
}

async function handleCommand(cmd, arg, chatId, threadId, role = 'owner', userId = '') {
  const name = String(cmd).replace(/^\//, '');
  if (role !== 'owner' && !VIEWER_COMMANDS.has(name)) {
    return send(chatId, threadId, 'Ваша роль — только чтение: команда недоступна.', true);
  }
  if (cmd === '/tag' || cmd === '/untag' || cmd === '/tags' || cmd === '/find' || cmd === '/tag_grant'
    || cmd === '/tag_revoke' || cmd === '/tag_access') {
    return handleTagCommand(cmd, arg, chatId, threadId, role, userId);
  }
  if (cmd === '/note') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const text = String(arg || '').trim();
    if (!text) return send(chatId, threadId, 'Формат: /note <текст> · /note list — последние; голосовое с подписью /note → черновик → подтверждение.', true);
    if (text === 'list' || text === 'список') return send(chatId, threadId, notes.formatNotes(notes.listNotes(5)), true);
    const res = notes.appendNote({ text, chatId, threadId, source: 'telegram-text' });
    return send(chatId, threadId, res.ok ? `📝 Заметка сохранена (${text.length} симв.). /note list — последние.` : 'Не смог сохранить: ' + res.error, true);
  }
  if (cmd === '/help' || cmd === '/start') return sendWith(chatId, threadId, helpText(), helpKeyboard(chatId));
  if (cmd === '/menu') return sendWith(chatId, threadId, '📚 Выберите раздел:', menuKeyboard());
  if (cmd === '/topics') {
    // Каталог тем — только чтение: state не меняется, темы не закрываются и не создаются.
    // Владельцу — темы всех групп (T-216), viewer — только своего чата (T-209).
    const recs = visibleTopicsRecords(chatId, role);
    const parsed = topicsIndex.parseArg(arg);
    const view = parsed.kind === 'projects' ? topicsIndex.areasView(recs) : topicsViewFor(recs, parsed, chatId);
    return answerTopics(chatId, threadId, view, { role });
  }
  if (cmd === '/registry') {
    // Витрина реестра — отдельной командой: каталог /topics остаётся каталогом тем.
    // Источник — снимок таймера (inbox/registry/registry.json): живых запросов
    // в DSH и Plane нет, state и темы не меняются.
    const snap = registryIndex.readSnapshot();
    const view = registryIndex.viewFor(snap, registryIndex.parseArg(arg));
    // parseArg не рождает незнакомых папок: stale здесь не появится, лишняя ветка не нужна.
    return sendWith(chatId, threadId, view.text, view.keyboard);
  }
  if (cmd === '/dashboard') {
    // Дашборд живёт в General (threadId 0): одно закреплённое сообщение на чат.
    if (role !== 'owner') return send(chatId, threadId, 'Дашборд создаёт и закрепляет только владелец.', true);
    const res = await dashboard.ensure(chatId);
    if (!res.ok) return send(chatId, threadId, 'Не смог обновить дашборд: ' + (res.error || 'ошибка'), true);
    if (res.created) {
      // Честно про пин: без права «Закреплять сообщения» дашборд всё равно живёт.
      return send(chatId, threadId, res.pinned
        ? '🛰 Дашборд создан и закреплён в General. Обновляется раз в 5 минут — без ваших сообщений.'
        : '🛰 Дашборд создан в General, но закрепить не удалось (нет права «Закреплять сообщения»). Он всё равно обновляется.', true);
    }
    return send(chatId, threadId, `🛰 Дашборд обновлён (${res.pinned ? 'закреплён' : 'без закрепления — нет прав'}).`, true);
  }
  if (cmd === '/link') {
    // Свежая ссылка с токеном: сначала файл от обёртки, иначе логи контейнера dsh
    // с момента старта. Ссылка даёт вход в веб-интерфейс; отправляем только владельцу.
    let token = '';
    try {
      const fromFile = fs.readFileSync('/root/.dsh/web-token', 'utf8').match(/token=([A-Za-z0-9_-]+)/);
      if (fromFile) token = fromFile[1];
    } catch {}
    if (!token) {
      try {
        const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
        const base = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh';
        const inspect = await (await fetch(base + '/json', { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(10000) })).json();
        const since = Math.floor(Date.parse(inspect.State.StartedAt) / 1000);
        const logs = (await (await fetch(`${base}/logs?stdout=1&stderr=1&since=${since}&tail=all`, { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(15000) })).text()).replace(/\u0000/g, '');
        const m = [...logs.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
        if (m.length) token = m[m.length - 1][1];
      } catch (e) { console.error('link: токен из логов:', e.message); }
    }
    const url = token ? `${MINIAPP.replace(/\/?$/, '/')}?token=${token}` : MINIAPP;
    const tail = token
      ? '\n\nСсылка с одноразовым токеном входа. Перешлите себе и откройте в браузере.'
      : '\n\nТокен сейчас недоступен — откройте mini app, вход уже должен быть активен.';
    return send(chatId, threadId, `🖥 Веб-интерфейс агента:\n${url}${tail}`, false);
  }
  if (cmd === '/status') return send(chatId, threadId, await statusText(), true);
  if (cmd === '/backup') {
    const mode = (arg || '').trim().toLowerCase();
    if (mode === 'watch' || mode === 'here' || mode === 'on') {
      bindBackupTopic(chatId, threadId);
      return send(chatId, threadId,
        `🗄 Ежедневный отчёт о бэкапах будет приходить сюда после 06:00 МСК.
Выключить: /backup off`, true);
    }
    if (mode === 'off') {
      clearBackupTopic();
      return send(chatId, threadId, 'Отчёты о бэкапах выключены.', true);
    }
    try { return send(chatId, threadId, await opsRun('backup_status'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить статус бэкапов: ${e.message}`, true); }
  }
  if (cmd === '/mail') {
    const n = (arg || '5').trim();
    return tasks.schedule(chatId, threadId, `Покажи последние ${n} писем из входящих через mcp__yandex_mail: отправитель, тема, дата. Кратко, списком.`);
  }
  if (cmd === '/calendar') {
    return tasks.schedule(chatId, threadId, 'Что в календаре на сегодня и ближайшие три дня? Используй mcp__yandex_calendar. Кратко.');
  }
  if (cmd === '/disk') {
    return tasks.schedule(chatId, threadId, 'Покажи последние пять файлов на Яндекс Диске через mcp__yandex_disk. Кратко.');
  }
  if (cmd === '/meetings') {
    return tasks.schedule(chatId, threadId, 'Покажи ближайшие встречи в Телемосте через mcp__yandex_telemost. Если пусто — так и скажи.');
  }
  if (cmd === '/org') {
    return tasks.schedule(chatId, threadId, 'Покажи организацию Яндекс 360 через mcp__yandex_admin: список организаций, подразделения, группы и число сотрудников. Кратко, списком, без персональных данных.');
  }
  if (cmd === '/inbox') {
    // Research inbox: публичный текст/субтитры → заметка JSON. Файлы — наши загрузки,
    // raw_text живёт 12 месяцев; share-ссылки Perplexity и приватные адреса не читаем.
    const res = await handleInbox({ arg });
    return send(chatId, threadId, res.text, true);
  }
  if (cmd === '/open' || cmd === '/rebind') {
    // Отвечаем до поиска сессии: человек должен понять отказ, а не ждать сеть.
    const here = bindingModel.get(chatId, threadId);
    if (isServiceTopic(here, chatId, threadId, TOPIC_ALIASES)) {
      return send(chatId, threadId, SERVICE_TOPIC_BIND_HINT, true);
    }
    const raw = (arg || '').trim();
    const { alias, move: forcedMove, unknown, needle } = parseFlags(raw);
    if (unknown.length) {
      // Раньше неизвестный флаг тихо шёл в поиск и бот отвечал «Не нашёл».
      return send(chatId, threadId,
        `Флаг ${unknown[0]} не распознан. Есть: ${KNOWN_FLAGS.join(', ')}.`, true);
    }
    if (!needle) {
      return send(chatId, threadId, cmd === '/rebind'
        ? 'Формат: /rebind <id|название> — перепривязать эту тему к другой сессии.'
        : 'Укажи id или название сессии. Список — /sessions', true);
    }
    const current = bindingModel.get(chatId, threadId);
    if (cmd === '/rebind' && (!current || !current.sessionId)) {
      return send(chatId, threadId, 'В этой теме ещё нет привязки — сначала /open <id|название>.', true);
    }
    let found;
    try { found = await lookupSession(needle); }
    catch (e) { return send(chatId, threadId, 'Не смог получить список сессий: ' + e.message, true); }
    if (found.status === 'not-found') return send(chatId, threadId, 'Не нашёл такую сессию. Список — /sessions', true);
    if (found.status === 'ambiguous') {
      return sendWith(chatId, threadId,
        `Нашёл несколько сессий по «${needle.slice(0, 40)}» — выберите нужную:`,
        ambiguousKeyboard(found.candidates));
    }
    if (alias) {
      const conflict = aliasConflict(current, found.session);
      if (conflict) {
        return send(chatId, threadId,
          `Эта тема уже привязана к сессии «${conflict.title}».\nАлиас — вторая тема к той же сессии, поэтому здесь он не сработает.\n`
          + `• Перенести сюда: /rebind ${needle}\n• Или /open ${needle} --alias в теме без привязки (например, в General-группе).`, true);
      }
    }
    const res = await bindSessionToTopic(chatId, threadId, found.session, {
      alias, move: cmd === '/rebind' ? true : forcedMove,
    });
    if (!res.ok) {
      if (res.error === 'already-bound') {
        const where = (res.conflicts || []).map((k) => {
          const b = bindingModel.getByKey(k);
          const t = k.split(':')[1];
          return `• ${t === '0' ? 'General' : '#' + t} — «${(b && b.title) || 'сессия'}»`;
        }).join('\n');
        return send(chatId, threadId,
          `Эта сессия уже привязана к другой теме:\n${where}\n\nПеренести сюда: /rebind ${needle}\nВторая тема-алиас: /open ${needle} --alias`, true);
      }
      return send(chatId, threadId, 'Не смог привязать: ' + (res.error || res.message || 'ошибка'), true);
    }
    // После /open сверяем состояние с session/list (docs/telegram-bridge-rebind §6.1).
    reconcileOnce().catch((e) => console.error('reconcile после /open:', e.message));
    const tail = res.alias
      ? '\nЭто тема-алиас: реплики из веба дублируются в обе темы, primary остаётся у первой.'
      : '';
    const verb = cmd === '/rebind' ? 'перепривязана' : 'привязана';
    return send(chatId, threadId,
      `Тема ${verb} к сессии «${res.topicName}».
Теперь бот и веб работают с ней одновременно: ответы видны с обеих сторон.${tail}`, true);
  }
  if (cmd === '/unbind') {
    const current = bindingModel.get(chatId, threadId);
    if (!current) return send(chatId, threadId, 'В этой теме нет привязки.', true);
    bindingModel.unbind(chatId, threadId);
    watchers.sync();
    const tail = current.sessionId
      ? ` Сессия ${shortSessionId(current.sessionId)} не архивирована — она осталась в вебе.` : '';
    return send(chatId, threadId, `🔗 Привязка снята.${tail}`, true);
  }
  if (cmd === '/bindings') {
    const rows = bindingModel.list().filter((b) => b.chatId === Number(chatId));
    if (!rows.length) return send(chatId, threadId, 'Привязок пока нет. /open <id|название> — привязать тему.', true);
    const currentKey = bindingModel.keyOf(chatId, threadId);
    const lines = rows.map((b) => {
      const mark = b.key === currentKey ? '➡️' : '•';
      const status = bindingModel.STATUS_LABEL[b.status] || b.status;
      const checked = b.checkedAt ? require('./lib/format').stamp(b.checkedAt) : 'никогда';
      const where = b.threadId ? '#' + b.threadId : 'General';
      // Состояние темы в таблице: закрыта автоматикой архива или открыта (TZ docs/archive-sync.md).
      const topicState = b.threadId ? ` · тема ${b.topicClosed ? 'закрыта' : 'открыта'}` : '';
      const tagLine = Array.isArray(b.tags) && b.tags.length ? ' · 🏷 ' + b.tags.map((t) => '#' + t).join(' ') : '';
      return `${mark} ${where} — ${(b.title || 'без названия').slice(0, 50)}\n   ${status}${b.primary ? ' · primary' : ''} · ${shortSessionId(b.sessionId || '—')}${topicState}${tagLine} · проверено ${checked}${b.lastError ? ' · ' + String(b.lastError).slice(0, 40) : ''}`;
    });
    const c = rows.reduce((acc, b) => { acc.total += 1; acc[b.status] = (acc[b.status] || 0) + 1; return acc; },
      { total: 0, active: 0, stale: 0, orphan: 0, pending: 0 });
    const kb = await bindingsKeyboard(rows, currentKey, chatId);
    return sendWith(chatId, threadId,
      `🔗 Привязки этого чата\n\n${lines.join('\n')}\n\nВсего: ${c.total}, активных ${c.active}, stale ${c.stale}, orphan ${c.orphan}, pending ${c.pending}.`, kb);
  }
  if (cmd === '/sessions') {
    const topics = new Map();
    for (const b of bindingModel.list()) {
      if (!b.sessionId) continue;
      const where = b.threadId ? `#${b.threadId}` : 'General';
      // Метка группы: по /sessions видно, в какой группе тема (T-216).
      const group = groupLabelOfChat(b.chatId);
      const place = group && group !== 'основная' ? `${where} [${group}]` : where;
      const suffix = b.status === 'active' ? place : `${place}, ${bindingModel.STATUS_LABEL[b.status] || b.status}`;
      topics.set(b.sessionId, suffix);
    }
    const all = allSessions();
    if (!all.length) return send(chatId, threadId, 'Сессий пока нет.', true);
    const shown = all.slice(0, 12);
    const rows = shown.map((s, i) => {
      const short = s.id.replace('session-', '').slice(0, 8);
      const where = topics.get(s.id) ? `тема ${topics.get(s.id)}` : 'без темы в боте';
      const when = require('./lib/format').stamp(s.mtime);
      return `${i + 1}. **${s.title || 'без названия'}** (${short}) — ${when}, ${where}`;
    });
    const tail = `\n\nВсего сессий: ${all.length}, показаны последние ${Math.min(12, all.length)}.` +
      `\nКнопки 🔗 ниже открывают сессию в веб-интерфейсе: ${MINIAPP}` +
      '\nСессию из веба можно привязать к теме: /open <id|название> — и продолжить здесь; ответы будут видны с обеих сторон.';
    return sendWith(chatId, threadId, `Сессии:\n${rows.join('\n')}${tail}`, sessionsKeyboard(shown));
  }
  if (cmd === '/health') {
    try {
      const res = await opsRun('resources');
      const dock = await opsRun('docker_ps');
      return send(chatId, threadId, res + '\n\n' + dock + '\n\nГрафики: https://beszel.offlinenet.io', true);
    } catch (e) {
      return send(chatId, threadId, `Не смог получить метрики: ${e.message}`, true);
    }
  }
  if (cmd === '/containers') {
    try { return send(chatId, threadId, await opsRun('docker_ps'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить список контейнеров: ${e.message}`, true); }
  }
  if (cmd === '/deploy') return send(chatId, threadId, 'Portainer: https://infra.offlinenet.io', true);
  if (cmd === '/server') {
    try { return send(chatId, threadId, await serverText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог собрать состояние: ' + e.message, true); }
  }
  if (cmd === '/usage') {
    const sid = (bindingModel.get(chatId, threadId) || {}).sessionId;
    try { return send(chatId, threadId, await usageText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог получить токены: ' + e.message, true); }
  }
  if (cmd === '/model') {
    const sid = (bindingModel.get(chatId, threadId) || {}).sessionId;
    const spec = (arg || '').trim();
    try {
      if (!spec) return send(chatId, threadId, await modelText(sid), true);
      // Смена из Telegram уже отвечена этой командой: зеркальная строка «🧠 Модель» не нужна.
      if (sid) watchers.muteModelNotice(sid);
      return send(chatId, threadId, await setModelText(sid, spec), true);
    } catch (e) { return send(chatId, threadId, 'Не смог переключить модель: ' + e.message, true); }
  }
  if (cmd === '/plan') {
    const sid = (bindingModel.get(chatId, threadId) || {}).sessionId;
    try { return send(chatId, threadId, await planText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать план: ' + e.message, true); }
  }
  if (cmd === '/goal') {
    const sid = (bindingModel.get(chatId, threadId) || {}).sessionId;
    try { return send(chatId, threadId, await goalText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать цель: ' + e.message, true); }
  }
  if (cmd === '/logs') {
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return send(chatId, threadId, 'Формат: /logs <контейнер> [строк]', true);
    try { return send(chatId, threadId, await logsText(parts[0], parts[1]), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать логи: ' + e.message, true); }
  }
  if (cmd === '/alerts') {
    try { return send(chatId, threadId, await alertsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать мониторы: ' + e.message, true); }
  }
  if (cmd === '/alerts_topic') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    if (!threadId) return send(chatId, threadId, 'Открой тему, которую хочешь сделать темой алертов.', true);
    state.alertsThread = threadId;
    save();
    return send(chatId, threadId, `🔔 Алерты Kuma будут приходить в эту тему (#${threadId}).`, true);
  }
  if (cmd === '/remind') {
    const m = /^(\S+)\s+([\s\S]+)$/.exec((arg || '').trim());
    if (!m) return send(chatId, threadId, 'Формат: /remind <когда> <что>\nНапример: /remind 30m проверить бэкап', true);
    const r = addReminder(chatId, threadId, m[1], m[2]);
    return send(chatId, threadId, r.error || r.text, true);
  }
  if (cmd === '/reminders') return send(chatId, threadId, listReminders(chatId), true);
  if (cmd === '/forget') {
    const id = (arg || '').trim();
    state.reminders = (state.reminders || []).filter((r) => r.id !== id);
    save();
    return send(chatId, threadId, id ? `Убрал напоминание ${id}.` : 'Формат: /forget <id>', true);
  }
  if (cmd === '/searches') {
    try { return send(chatId, threadId, await searchesText(Number((arg || '').trim()) || 10), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true); }
  }
  if (cmd === '/certs') {
    try { return send(chatId, threadId, await certsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог проверить сертификаты: ' + e.message, true); }
  }
  if (cmd === '/queue') {
    // Своя очередь бота известна всегда; состояние агента DSH — только для сессии темы
    // и только если API отвечает. Без этого экран оставался пустым и молчал.
    const sid = (bindingModel.get(chatId, threadId) || {}).sessionId;
    let agent = null, agentError = '';
    if (sid) {
      try { agent = await agentState(sid); }
      catch (e) { agentError = e.message; }
    }
    return send(chatId, threadId, queue.statusText({
      chatId, threadId, agent, agentError, hasSession: Boolean(sid),
    }), true);
  }
  if (cmd === '/metrics') {
    // Метрики этапа 2: доставка зеркала, задержка, реконнекты, stale, очередь.
    try { return send(chatId, threadId, metrics.text(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог собрать метрики: ' + e.message, true); }
  }
  if (cmd === '/export') {
    const rec = bindingModel.get(chatId, threadId);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме нет сессии.', true);
    try {
      const file = await exportSession(rec.sessionId, rec.title);
      await sendFile(chatId, threadId, file);
    } catch (e) { return send(chatId, threadId, 'Не смог экспортировать: ' + e.message, true); }
    return;
  }
  if (cmd === '/restart') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /restart <контейнер>', true);
    return sendWith(chatId, threadId, `Перезапустить контейнер «${name}»?`, { inline_keyboard: [[
      { text: '♻️ Перезапустить', callback_data: 'act:restart:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/update') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /update <стек>', true);
    return sendWith(chatId, threadId, `Обновить стек «${name}»: перечитать образ и пересоздать контейнеры?`, { inline_keyboard: [[
      { text: '📦 Обновить', callback_data: 'act:update:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/plugins') return send(chatId, threadId, pluginsText(), true);
  if (cmd === '/vet') {
    const name = (arg || '').trim();
    if (!name) return send(chatId, threadId, 'Формат: /vet <пакет или плагин> — проверю перед установкой.', true);
    if (!/^[@a-zA-Z0-9][@a-zA-Z0-9._/-]{0,119}$/.test(name)) {
      return send(chatId, threadId, 'Имя пакета выглядит странно — проверь и повтори.', true);
    }
    return tasks.schedule(chatId, threadId,
      `Проверь плагин «${name}» статическим аудитом: node scripts/plugin-audit.mjs ${name} ` +
      '(скрипт только скачивает и читает файлы, ничего не устанавливает и не исполняет). ' +
      'Не устанавливай плагин, не меняй файлы и профиль. Пришли короткий вердикт: ' +
      'риск (SAFE/LOW/MEDIUM/HIGH), есть ли [REVIEW], что именно нашли и что стоит ' +
      'проверить руками перед установкой. Если аудитор не отработал — скажи прямо, не угадывай.');
  }
  if (cmd === '/files') return send(chatId, threadId, repoText(), true);
  if (cmd === '/search') {
    const q = (arg || '').trim();
    if (!q) return send(chatId, threadId, 'Формат: /search <запрос>', true);
    try {
      const res = await fetch(`http://search-mcp:8080/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search', arguments: { query: q, limit: 5 } } }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json();
      const text = data && data.result && data.result.content && data.result.content[0] && data.result.content[0].text;
      return send(chatId, threadId, text ? `🔎 ${q}\n\n${text}` : 'Пусто.', true);
    } catch (e) { return send(chatId, threadId, 'Поиск недоступен: ' + e.message, true); }
  }
  if (cmd === '/history') {
    const rec = bindingModel.get(chatId, threadId);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    const want = Math.min(Math.max(Number((arg || '').trim()) || 20, 2), 60);
    try {
      const api = await getApi();
      const page = await api.call('session/page', {
        request: { address: { kind: 'session', sessionId: rec.sessionId }, maxMessages: want * 4 },
      });
      const events = (page.records || []).map((r) => r.event).filter(Boolean);
      const msgs = [];
      for (const ev of events) {
        const text = messageText(ev.data);
        if (!text) continue;
        if (ev.type === 'user/message') {
          if (skipMirror(text)) continue;
          msgs.push({ who: '👤', text });
        } else if (ev.type === 'assistant/message') {
          msgs.push({ who: '🤖', text });
        }
      }
      const tail = msgs.slice(-want);
      if (!tail.length) return send(chatId, threadId, 'В этой сессии пока нет сообщений.', true);
      const body = tail.map((m) => `${m.who} ${String(m.text).replace(/\s+/g, ' ').slice(0, 600)}`).join('\n\n');
      return send(chatId, threadId, `🗂 Последние ${tail.length} сообщений:\n\n${body}`, false);
    } catch (e) {
      return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true);
    }
  }
  if (cmd === '/retitle') {
    const api = await getApi();
    const list = await api.listSessions();
    const byId = new Map((list.items || []).map((s) => [s.sessionId, s]));
    let changed = 0, skipped = 0;
    for (const rec of bindingModel.list()) {
      if (!rec.threadId || !rec.sessionId || rec.chatId !== Number(chatId)) continue;
      if (isServiceTopic(rec, null, null, TOPIC_ALIASES)) { skipped++; continue; }
      const s = byId.get(rec.sessionId);
      const cwd = (s && s.cwd) || rec.area || WORKDIR;
      const title = (s && s.projections && s.projections.values && s.projections.values.title) || rec.title || 'Сессия';
      const want = topicName(cwd, title, rec.sessionId || rec.key);
      if (isProtectedTopicName(want)) { skipped++; continue; }
      const r = await tg('editForumTopic', { chat_id: chatId, message_thread_id: rec.threadId, name: want });
      if (r.ok) { changed++; bindingModel.touch(rec.key, { title, area: cwd, topicName: want }); }
      else console.error('retitle:', rec.threadId, r.description);
    }
    return send(chatId, threadId, `🏷 Обновил заголовков: ${changed}` + (skipped ? `; служебных пропустил: ${skipped}` : ''), true);
  }
  if (cmd === '/delete') {
    const rec = bindingModel.get(chatId, threadId);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    return sendWith(chatId, threadId,
      'Удалить сессию этой темы?\nИстория уйдёт в архив, привязка темы снимется.',
      { inline_keyboard: [[{ text: '🗑 Удалить', callback_data: 'del:ask' }, { text: 'Отмена', callback_data: 'del:no' }]] });
  }
  if (cmd === '/role') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      return send(chatId, threadId, 'Формат: /role <user_id> owner|viewer\nУбрать: /role <user_id> off', true);
    }
    const [uid, what] = parts;
    if (!/^\d+$/.test(uid)) return send(chatId, threadId, 'Нужен числовой Telegram user id (узнать: /id).', true);
    state.roles = state.roles || {};
    if (what === 'off') { delete state.roles[uid]; save(); return send(chatId, threadId, `Убрал роль у ${uid}`, true); }
    if (what !== 'owner' && what !== 'viewer') return send(chatId, threadId, 'Роль: owner или viewer.', true);
    // Владельца из настроек не понижаем: roleOf всё равно вернёт owner (инцидент 05.12),
    // а сообщение «роль выдана» вводило бы в заблуждение.
    if (what !== 'owner' && USER_ROLES.get(uid) === 'owner') {
      return send(chatId, threadId, 'Этот id — владелец из настроек (ALLOWED_USERS): понизить его нельзя, иначе доступ потеряется. Если владелец другой — уберите id из настроек.', true);
    }
    state.roles[uid] = what;
    save();
    return send(chatId, threadId, `Роль ${what} выдана пользователю ${uid}.`, true);
  }
  if (cmd === '/users') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const lines = [];
    for (const [id, r] of USER_ROLES.entries()) lines.push(`• ${id} — ${r} (из настроек)`);
    for (const [id, r] of Object.entries(state.roles || {})) lines.push(`• ${id} — ${r} (выдано в боте)`);
    return send(chatId, threadId, lines.length ? '👥 Доступ к боту:\n' + lines.join('\n') : 'Кроме вас доступа ни у кого нет.', true);
  }
  if (cmd === '/publish') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const withChannel = /channel|канал/i.test(arg || '');
    const task = withChannel
      ? 'Пересобери журнал, выложи на сайт и опубликуй анонс последней записи в канал: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py с FTP-переменными из /opt/stacks/dsh/secrets/ftp.env, после — publish.py. Отчитайся коротко.'
      : 'Пересобери журнал и выложи на сайт: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py, взяв FTP_HOST/FTP_USER/FTP_PASS из /opt/stacks/dsh/secrets/ftp.env (не печатай пароль). Отчитайся коротко.';
    return tasks.schedule(chatId, threadId, task, { chat: { id: chatId }, message_id: 0 });
  }
  if (cmd === '/cleanup') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const api = await getApi();
    const list = await api.listSessions();
    const live = new Set((list.items || []).map((s) => s.sessionId));
    const dead = bindingModel.list().filter((b) => b.chatId === Number(chatId) && b.sessionId && !live.has(b.sessionId));
    if (!dead.length) return send(chatId, threadId, '✅ Осиротевших тем нет.', true);
    let removed = 0;
    for (const b of dead) {
      if (b.threadId) {
        const r = await tg('deleteForumTopic', { chat_id: chatId, message_thread_id: b.threadId });
        if (!r.ok && !/not found|TOPIC_ID_INVALID/i.test(String(r.description))) console.error('cleanup topic:', r.description);
      }
      bindingModel.unbind(chatId, b.threadId);
      removed++;
    }
    watchers.sync();
    return send(chatId, threadId, `🧹 Убрал осиротевших тем: ${removed}`, true);
  }
  if (cmd === '/sync_auto') { return handleCommand('/sync', 'auto ' + (arg || ''), chatId, threadId, role); }
  if (cmd === '/sync' && (arg || '').trim().toLowerCase().startsWith('auto')) {
    const rest = (arg || '').trim().split(/\s+/).slice(1).join(' ').trim();
    const areas = autoAreas();
    const catalog = await autoSyncCatalog().catch(() => []);
    const view = () => autoSyncView(catalog, autoAreas());
    if (!rest) {
      return send(chatId, threadId,
        `🔄 Авто-синхронизация тем\n\n${view()}\n\nВключить/выключить: /sync auto <номер>\nВыключить всё: /sync auto off`,
        true);
    }
    if (/^\d+$/.test(rest)) {
      const list = [...new Set([...areas, ...catalog])].sort();
      const abs = list[Number(rest) - 1];
      if (!abs) return send(chatId, threadId, `Нет области №${rest}. Полный список: /sync auto`, true);
      if (areas.includes(abs)) {
        state.autoSync = areas.filter((a) => a !== abs);
        save();
        console.log('autosync: выключил', abs);
        return send(chatId, threadId, `⚪ Выключил: ${abs}\n\n${view()}`, true);
      }
      state.autoSync = [...areas, abs];
      save();
      const made = await autoSyncOnce().catch(() => 0);
      console.log('autosync: включил', abs, 'новых тем:', made);
      return send(chatId, threadId,
        `🟢 Включил: ${abs}${made ? `\nСоздал тем: ${made}` : ''}\n\n${view()}`,
        true);
    }
    if (rest === 'off' || rest.startsWith('off ')) {
      const target = rest.slice(3).trim();
      if (!target) { state.autoSync = []; save(); return send(chatId, threadId, `Авто-синхронизация выключена целиком.\n\n${view()}`, true); }
      const abs = target.startsWith('/') ? target : path.resolve(WORKDIR, target);
      state.autoSync = areas.filter((a) => a !== abs);
      save();
      return send(chatId, threadId, `Убрал из наблюдения: ${abs}\n\n${view()}`, true);
    }
    const abs = rest.startsWith('/') ? rest : path.resolve(WORKDIR, rest);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    if (!areas.includes(abs)) { state.autoSync = [...areas, abs]; save(); }
    const made = await autoSyncOnce().catch(() => 0);
    return send(chatId, threadId,
      `🔄 Наблюдаю область: ${abs}\n${made ? 'Создал тем сейчас: ' + made : 'Новых сессий пока нет — темы появятся сами.'}\n\n${view()}`,
      true);
  }
  if (cmd === '/reconcile') {
    // Ручная сверка привязок и пакетная синхронизация тем с вебом (архив ↔ тема).
    // Тот же текст, что у кнопки «🔄 Сверить» в /bindings.
    try {
      const s = await reconcileOnce();
      await dashboard.refresh().catch((e) => console.error('dashboard после /reconcile:', e.message));
      return send(chatId, threadId,
        summaryText(s), true);
    } catch (e) {
      return send(chatId, threadId, 'Не смог сверить: ' + e.message, true);
    }
  }
  if (cmd === '/archive_sync') {
    // Автоматика «архив сессии ↔ тема» (docs/archive-sync.md): по умолчанию выключена,
    // включает только владелец: поведение меняет вид группы.
    const mode = (arg || '').trim().toLowerCase();
    if (!mode) return send(chatId, threadId, archiveSync.statusText(), true);
    if (mode === 'on' || mode === 'вкл') {
      archiveSync.setEnabled(true);
      return send(chatId, threadId, '🟢 Автоматика включена.\n' + archiveSync.statusText(), true);
    }
    if (mode === 'off' || mode === 'выкл') {
      archiveSync.setEnabled(false);
      return send(chatId, threadId, '⚪ Автоматика выключена.\n' + archiveSync.statusText(), true);
    }
    const mm = mode.match(/^mode[= ](close|delete)$/);
    if (mm) {
      const set = archiveSync.setMode(mm[1]);
      return send(chatId, threadId, `🗄 Режим архива: ${set}.
` + archiveSync.statusText(), true);
    }
    return send(chatId, threadId, 'Формат: /archive_sync on|off|mode=close|mode=delete — без аргумента показываю состояние.', true);
  }
  if (cmd === '/sync') {
    // Сверка перед /sync: stale не должен выглядеть привязанным (B6).
    try { await reconcileOnce(); } catch (e) { console.error('reconcile перед /sync:', e.message); }
    let rows = [];
    // Проверяем по всем группам: сессия с темой в другой группе — не потеря
    // и не повод создавать дубль (T-215).
    try { rows = await unmappedSessions(null, 8); }
    catch (e) { return send(chatId, threadId, 'Не смог получить сессии: ' + e.message, true); }
    const stale = bindingModel.list().filter((b) => b.chatId === Number(chatId) && b.status === 'stale');
    const staleNote = stale.length
      ? `\n\n⚠️ Есть stale-привязки: ${stale.length}. Их сессии не предлагаю как новые темы — сначала /rebind или /unbind (см. /bindings).`
      : '';
    if (!rows.length) {
      return send(chatId, threadId, '✅ Все живые сессии привязаны к темам.' + staleNote, true);
    }
    const list0 = rows.map((r, i) => `${i + 1}. ${r.title.slice(0, 60)}`).join('\n');
    return sendWith(chatId, threadId,
      `Нашёл сессии без темы (${rows.length}):\n\n${list0}\n\nСоздать темы в группах их областей?${staleNote}`,
      { inline_keyboard: [[
        { text: '📂 Создать темы', callback_data: 'sync:go' },
        { text: 'Отмена', callback_data: 'sync:cancel' },
      ]] });
  }
  if (cmd === '/area') {
    const rec = bindingModel.get(chatId, threadId);
    // Область — заготовка под сессию; в служебной теме сессии не будет.
    if (isServiceTopic(rec, chatId, threadId, TOPIC_ALIASES)) {
      return send(chatId, threadId, SERVICE_TOPIC_BIND_HINT, true);
    }
    const raw = (arg || '').trim();
    if (!raw) {
      const cur = (rec && rec.area) || WORKDIR;
      return send(chatId, threadId, `📁 Область темы: ${cur}\nПоменять: /area projects/crypto`, true);
    }
    const abs = raw.startsWith('/') ? raw : path.resolve(WORKDIR, raw);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    }
    if (rec && rec.sessionId) {
      return send(chatId, threadId, 'В теме уже есть сессия — область задаётся до её создания. Создайте новую тему (или /new) и задайте область там.', true);
    }
    bindingModel.ensureTopic(chatId, threadId, abs);
    return send(chatId, threadId, `📁 Область темы: ${abs}\nТеперь напишите задачу — сессия появится в этой области.`, true);
  }
  if (cmd === '/title') {
    const name = (arg || '').trim().slice(0, 60);
    const key = bindingModel.keyOf(chatId, threadId);
    const rec = bindingModel.get(chatId, threadId);
    if (!name) return send(chatId, threadId, 'Формат: /title <новое название>', true);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме ещё нет сессии — напишите задачу.', true);
    if (isServiceTopic(rec, chatId, threadId, TOPIC_ALIASES) || isProtectedTopicName(topicName(rec.area || WORKDIR, name, rec.sessionId || rec.key))) {
      return send(chatId, threadId, 'Служебную тему не переименовываю: имя ей задаёт человек.', true);
    }
    try {
      await getApi().then((api) => api.rename(rec.sessionId, name));
    } catch (e) { return send(chatId, threadId, 'Не смог переименовать сессию: ' + e.message, true); }
    const full = topicName(rec.area || WORKDIR, name, rec.sessionId || rec.key);
    bindingModel.touch(key, { title: name, topicName: full });
    if (threadId) await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name: full });
    return send(chatId, threadId, `✏️ Тема и сессия: «${name}»`, true);
  }
  if (cmd === '/new') {
    const name = (arg || '').trim() || `Сессия ${new Date().toLocaleString('ru-RU')}`;
    if (isProtectedTopicName(name)) return send(chatId, threadId, 'Такое имя — служебное («Алерты», «Кросс-тест отчёт», «Входящие»): такую тему не создаю. Выберите другое.', true);
    const rec = bindingModel.get(chatId, threadId);
    const r = await telegramTools.createTopic(chatId, name, { area: (rec && rec.area) || WORKDIR });
    if (r.ok) await send(chatId, r.result.message_thread_id, 'Тема создана. Пиши задачу — это отдельная сессия агента.', true);
    else await send(chatId, threadId, 'Не смог создать тему. Нужно право «Управление темами» у бота.', true);
    return;
  }
  if (cmd === '/stop') {
    // Отмена текущего хода и снятие очереди темы живут в tasks: там же apiStops и процесс.
    const res = await tasks.stopTurn(chatId, threadId);
    return send(chatId, threadId, res.text, true);
  }
  if (cmd === '/file') {
    const err = await openFile(chatId, threadId, arg);
    if (err) return send(chatId, threadId, err, true);
    return;
  }
  await send(chatId, threadId, 'Не знаю такую команду. /help', true);
}

module.exports = {
  aliasConflict,
  handleCommand, handleTagCommand, resolveSession, bindSessionToTopic, openSessionById, sessionView,
  showTopics, topicsViewFor, topicsRecords, allTopicsRecords, visibleTopicsRecords,
};
