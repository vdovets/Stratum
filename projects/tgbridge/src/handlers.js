/**
 * @file src/handlers.js
 * @role Входящие события Telegram: сообщения, кнопки, ответы на вопрос агента.
 * @exports handleMessage, handleCallback, handleChatMember, answerPendingQuestion
 * @uses commands, tasks, approvals, ops, media, sessions, telegram, roles, store, bindings, watchers, transport-api
 * @invariants Чужой user id не получает ничего; ответ на вопрос не превращается в новую задачу.
 */
const { handleCommand, openSessionById, showTopics, topicsViewFor, topicsRecords, visibleTopicsRecords } = require('./commands');
const { schedule, stopTurn } = require('./tasks');
const { send, sendWith, tg, openFile } = require('./lib/telegram');
const { state, save } = require('./store');
const bindingModel = require('./features/bindings');
const watchers = require('./features/watchers');
const { ALLOWED, WORKDIR, TOPIC_ALIASES } = require('./config');
const { applyEventDecision } = require('./lib/decisions');
const { mdToHtml } = require('./lib/text');
const { roleOf } = require('./roles');
const { getApi } = require('./dsh/client');
const { unmappedSessions, createTopicForSession } = require('./features/sessions');
const { groupLabelOfChat } = require('./features/groups');
const { sendEphemeral } = require('./features/telegram-tools');
const { reconcileOnce, summaryText } = require('./features/reconcile');
const { ensureGeneralBinding } = require('./features/general');
const { topicName } = require('./lib/areas');
const archiveSync = require('./features/archive-sync');
const { isProtectedTopicName, isServiceTopic, SERVICE_TOPIC_HINT, SERVICE_TOPIC_BIND_HINT } = require('./lib/topics');
const { restartContainer, updateStack, statusText } = require('./features/ops');
const { downloadPhoto, downloadDocument, transcribeVoice } = require('./lib/media');
const { menuGroupText } = require('./ui');
const transportApi = require('./dsh/transport-api');
const approvals = require('./features/approvals');
const questions = require('./features/questions');
const topicsIndex = require('./features/topics-index');
const { defaultDashboard: dashboard } = require('./features/dashboard');
const tagsModel = require('./features/tags');
const tagsView = require('./features/tags-view');
const registryIndex = require('./features/registry-index');
const tagIndex = require('./features/tag-index');
const notes = require('./features/notes');

/** Путь файла в рабочем пространстве (для кликабельной ссылки в вебе и в теме). */
function relPath(absPath) {
  const path = String(absPath || '');
  const root = String(WORKDIR || '').replace(/\/+$/, '') + '/';
  return path.startsWith(root) ? path.slice(root.length) : path;
}

/** Ответить на висящий вопрос агента (кнопка или текст). */
async function answerPendingQuestion(key, chatId, threadId, answer) {
  const pending = state.pendingQuestion && state.pendingQuestion[key];
  if (!pending) return false;
  const first = (pending.questions && pending.questions[0]) || {};
  const answers = [{ id: first.id, selected: answer.selected || [] }];
  if (answer.custom) answers[0].custom = answer.custom;
  for (const extra of (pending.questions || []).slice(1)) answers.push({ id: extra.id, selected: [] });
  // Сначала штатный ответ: агент продолжает с того же места, ничего не отменяя.
  let answered = false;
  for (let attempt = 0; attempt < 5 && !answered; attempt++) {
    try {
      const api = await getApi();
      answered = await api.answerQuestion(pending.sessionId, pending.callId, { answers });
    } catch (e) { console.error('native answer:', e.message); break; }
    if (!answered) await new Promise((r) => setTimeout(r, 700));
  }
  if (answered) {
    const what = answer.custom ? answer.custom : (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропуск');
    delete state.pendingQuestion[key];
    save();
    await send(chatId, threadId, `✅ Ответ отправлен: ${what}`, false);
    return true;
  }

  const live = transportApi.apiAnswers.get(key);
  if (live) {
    const text = answer.custom || (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропустить');
    delete state.pendingQuestion[key];
    save();
    try {
      await live(text);
      await send(chatId, threadId, `✅ Ответ отправлен: ${text}`, false);
    } catch (e) {
      console.error('answer live:', e.message);
      await send(chatId, threadId, 'Не смог передать ответ: ' + e.message, false);
    }
    return true;
  }
  try {
    const api = await getApi();
    const ok = await api.answerQuestion(pending.sessionId, pending.callId, { answers });
    delete state.pendingQuestion[key];
    save();
    const what = answer.custom ? answer.custom : (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропуск');
    await send(chatId, threadId, ok ? `✅ Ответ отправлен: ${what}` : '⚠️ Вопрос уже неактуален.', false);
    return true;
  } catch (e) {
    console.error('answer question:', e.message);
    await send(chatId, threadId, 'Не смог отправить ответ: ' + e.message, false);
    return true;
  }
}

/** General — тема threadId 0: только в ней каталог живёт закреплённым сообщением. */
function isGeneralThread(threadId) {
  return Number(threadId) === 0;
}

async function handleTopicsCallback(cb, chatId, threadId, role) {
  const stale = () => tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Список устарел — /topics' });
  // Кнопка «🏷 Теги» в каталоге: реестр с counts, возврат — в меню каталога.
  if (String(cb.data) === 'tp:tags') {
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    return tg('editMessageText', {
      chat_id: chatId, message_id: cb.message.message_id,
      text: tagsModel.registryText(topicsRecords(chatId)),
      reply_markup: { inline_keyboard: [[{ text: '⬅️ Назад', callback_data: 'tp:menu' }]] },
      disable_web_page_preview: true,
    });
  }
  // Кнопка «📋 Реестр» в каталоге: отдельная витрина в том же сообщении.
  if (String(cb.data) === 'tp:registry') {
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    const view = registryIndex.menuView(registryIndex.readSnapshot());
    return editRegistryView(chatId, cb.message.message_id, view);
  }
  const parsed = topicsIndex.parseCallback(cb.data);
  if (parsed.kind === 'stale' || parsed.kind === 'not-topics') return stale();
  if (parsed.kind === 'nolink') {
    return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Ссылка недоступна — откройте группу в Telegram' });
  }
  if (parsed.kind === 'page') return tg('answerCallbackQuery', { callback_query_id: cb.id });
  const view = topicsViewFor(visibleTopicsRecords(chatId, roleOf(cb.from && cb.from.id) || 'viewer'), parsed, chatId);
  if (view.kind === 'stale') return stale();
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  // Каталог живёт одним сообщением: сначала закреплённое меню General, иначе то,
  // где нажали. Дашборд не перерисовываем — он остаётся экраном бота.
  const dashboardId = state.dashboard && Number(state.dashboard.chatId) === Number(chatId)
    ? Number(state.dashboard.messageId) : 0;
  const pinId = isGeneralThread(threadId) && state.topicsPin && Number(state.topicsPin.chatId) === Number(chatId)
    ? Number(state.topicsPin.messageId) : 0;
  const pressedId = Number(cb.message.message_id) || 0;
  const messageId = pressedId === dashboardId ? 0 : (pinId || pressedId);
  return showTopics(chatId, threadId, view, { messageId, pin: role === 'owner' });
}

/**
 * Кнопки витрины реестра: правим то же сообщение (снимок перечитывается на каждом
 * нажатии), устаревший callback — подсказка, а не молчание.
 * @param {object} cb callback_query Telegram
 * @param {number} chatId
 */
async function handleRegistryCallback(cb, chatId) {
  const parsed = registryIndex.parseCallback(cb.data);
  if (parsed.kind === 'page') return tg('answerCallbackQuery', { callback_query_id: cb.id });
  const view = parsed.kind === 'stale' || parsed.kind === 'not-registry'
    ? { kind: 'stale' }
    : registryIndex.viewFor(registryIndex.readSnapshot(), parsed);
  if (view.kind === 'stale') {
    return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Список устарел — /registry' });
  }
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  return editRegistryView(chatId, cb.message.message_id, view);
}

/**
 * Правка сообщения витрины: markdown → HTML, при отказе Telegram — простым текстом.
 * Ссылки темы живут в markdown, поэтому HTML — основной путь, а не украшение.
 */
async function editRegistryView(chatId, messageId, view) {
  const rich = await tg('editMessageText', {
    chat_id: chatId, message_id: messageId,
    text: mdToHtml(view.text), parse_mode: 'HTML',
    reply_markup: view.keyboard, disable_web_page_preview: true,
  });
  if (rich.ok || /message is not modified/i.test(String(rich.description || ''))) return rich;
  return tg('editMessageText', {
    chat_id: chatId, message_id: messageId,
    text: view.text, reply_markup: view.keyboard, disable_web_page_preview: true,
  });
}

/** Кнопки General-дашборда: сам дашборд не перерисовываем, работаем в теме нажатия. */
async function handleDashboardCallback(cb, chatId, threadId, role) {
  const action = String(cb.data || '').slice(5);
  if (action === 'tags') return handleCommand('/tags', '', chatId, threadId, role);
  if (action === 'sessions') return handleCommand('/sessions', '', chatId, threadId, role);
  if (action === 'health') return handleCommand('/health', '', chatId, threadId, role);
  if (action === 'logs') return handleCommand('/logs', 'tgbridge 10', chatId, threadId, role);
  if (action === 'reconcile') {
    if (role !== 'owner') return send(chatId, threadId, 'Сверка — только владельцу.', true);
    try {
      const summary = await reconcileOnce();
      // Без force: правило «не чаще раза в 60 секунд» действует и после сверки.
      await dashboard.refresh().catch((e) => console.error('dashboard после сверки:', e.message));
      return send(chatId, threadId, summaryText(summary), true);
    } catch (e) { return send(chatId, threadId, 'Не смог сверить: ' + e.message, true); }
  }
  return send(chatId, threadId, 'Не знаю такое действие.', false);
}

/**
 * Кнопки тегов: «Снять #тег», «Все теги», «К тегам темы».
 * Право проверяется по нажавшему: owner или grant на эту тему; иначе — только ответ
 * в callback, сообщение не меняется (viewer видит, но не меняет).
 */
async function handleTagCallback(cb, chatId, threadId, role) {
  const data = String(cb.data || '');
  const userId = String((cb.from && cb.from.id) || '');
  const edit = (text, markup) => tg('editMessageText', {
    chat_id: chatId, message_id: cb.message.message_id,
    text, reply_markup: markup, disable_web_page_preview: true,
  });
  if (data === 'tag:menu') {
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    return edit(tagsModel.registryText(topicsRecords(chatId)), tagsModel.registryKeyboard());
  }
  if (data === 'tag:back') {
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    const rec = bindingModel.get(chatId, threadId);
    if (!rec) return edit('Это не тема бота — сначала /open.', { inline_keyboard: [] });
    return edit(tagsModel.topicTagsText(rec), tagsModel.topicTagsKeyboard(chatId, threadId, rec));
  }
  if (data === 'tag:page') return tg('answerCallbackQuery', { callback_query_id: cb.id });
  if (data === 'tag:cloud') {
    // Облако General: правим сообщение, где нажали — counts и кнопки свежие.
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    const cloud = tagsView.cloudView(topicsRecords(chatId), { chatId });
    return edit(cloud.text, cloud.keyboard);
  }
  if (data.startsWith('tag:h:')) {
    // Страница тега по короткому ключу: ключ не сошёлся — говорим «обновились».
    const parsed = tagsView.parseTagCallback(data);
    const resolved = tagsView.resolveTagKey(topicsRecords(chatId), parsed.key);
    if (!resolved || resolved.ambiguous) {
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Теги обновились — откройте /tags' });
    }
    // Фильтр из callback: область важнее статуса, но оба едут в ссылке страницы.
    const callbackFilter = parsed.area
      ? tagsView.parseFilter(parsed.area)
      : tagsView.parseFilter(parsed.status);
    const page = tagsView.tagPageView(topicsRecords(chatId), resolved.tag, {
      chatId, page: parsed.page, filter: callbackFilter,
    });
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    return edit(page.text, page.keyboard || { inline_keyboard: [] });
  }
  if (data.startsWith('tag:rm:')) {
    const rec = bindingModel.get(chatId, threadId);
    if (!rec) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Это не тема бота' });
    const tag = tagsModel.resolveTagRef(tagsModel.manualTags(rec), data.slice('tag:rm:'.length));
    if (!tag) {
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Теги обновились — откройте /tags' });
    }
    if (!(role === 'owner' || tagsModel.canUntag(chatId, threadId, userId))) {
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Снимать теги может владелец или тот, кому выдано право' });
    }
    const res = tagsModel.removeTag(chatId, threadId, tag, { by: userId, source: 'tg', reason: 'button' });
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: res.removed ? `Снял #${tag}` : `#${tag} и так не стоит` });
    const updated = bindingModel.get(chatId, threadId);
    return edit(tagsModel.topicTagsText(updated), tagsModel.topicTagsKeyboard(chatId, threadId, updated));
  }
  return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Не знаю такое действие' });
}
async function handleCallback(cb) {
  const chatId = cb.message.chat.id;
  if (!ALLOWED.includes(String(chatId))) return;
  const cbUser = cb.from && cb.from.id ? String(cb.from.id) : '';
  if (!roleOf(cbUser)) {
    console.error(`отказ: user ${cbUser} нажал кнопку в чате ${chatId}`);
    // Кнопку нажал человек не из списка доступа: ответ видит только он.
    return sendEphemeral({ chatId, threadId, userId: cbUser, text: 'Нет доступа: вас нет в списке ALLOWED_USERS.', reason: 'no-access-callback' });
  }
  const threadId = cb.message.message_thread_id || 0;
  // Каталог тем отвечает сам: у устаревшего callback должен быть текст, а второй
  // answerCallbackQuery Telegram уже не покажет.
  // Каталог и теги отвечают сами: им нужен свой текст в answerCallbackQuery.
  if (!/^(tp|tag|ev):/.test(String(cb.data || ''))) {
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
  }
  if (String(cb.data || '').startsWith('file:')) {
    if (roleOf(cbUser) !== 'owner') return sendEphemeral({ chatId, threadId, userId: cbUser, text: 'Файлы — только владельцу.', reason: 'file-owner-only' });
    const err = await openFile(chatId, threadId, String(cb.data).slice(5));
    if (err) return send(chatId, threadId, err, false);
    return;
  }
  if (String(cb.data || '').startsWith('ap:')) {
    const [, verdict, id] = String(cb.data).split(':');
    const pend = approvals.pendingApprovals.get(id);
    if (!pend) return send(chatId, threadId, 'Это подтверждение уже неактуально.', false);
    if (verdict === 'allow') pend.resolve('allowed-once', '✅ Разрешено вами в Telegram');
    else pend.resolve('rejected', '⛔ Отклонено вами в Telegram');
    return;
  }
  if (String(cb.data || '').startsWith('ev:')) {
    // Карточка события из приёмника: «Разобрать» / «Отклонить».
    // Решение пишется файлом рядом с карантином — его читает агент и приёмник.
    if (roleOf(cbUser) !== 'owner') {
      return sendEphemeral({ chatId, threadId, userId: cbUser, text: 'Решение по событию принимает владелец.', reason: 'ev-owner-only' });
    }
    const [, id, action] = String(cb.data).split(':');
    if (!id || (action !== 'take' && action !== 'drop')) {
      return send(chatId, threadId, 'Кнопка устарела: решения нет.', false);
    }
    const saved = applyEventDecision({ workdir: WORKDIR, id, action, by: cbUser, text: cb.message && cb.message.text });
    if (!saved.ok && saved.reason === 'already') {
      const was = saved.decided && saved.decided.action === 'take' ? 'взято' : 'отклонено';
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Решение уже принято: ' + was }).catch(() => {});
    }
    if (!saved.ok) return send(chatId, threadId, 'Не удалось записать решение: ' + (saved.error || saved.reason), false);
    // Кнопки больше не нужны: убираем клавиатуру, чтобы второй раз не нажимали.
    await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } })
      .catch(() => {});
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: action === 'take' ? '▶️ Взято' : '⏹ Отклонено' }).catch(() => {});
    return send(chatId, threadId, (action === 'take' ? '▶️ Событие взято: ' : '⏹ Событие отклонено: ') + id, false);
  }
  if (String(cb.data || '').startsWith('menu:')) {
    const g = String(cb.data).slice(5);
    return send(chatId, threadId, menuGroupText(g), false);
  }
  if (String(cb.data || '').startsWith('del:')) {
    const rec = bindingModel.get(chatId, threadId);
    if (String(cb.data) === 'del:no') {
      try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
      return send(chatId, threadId, 'Отменил.', true);
    }
    if (String(cb.data) === 'del:ask') {
      if (!rec || !rec.sessionId) return send(chatId, threadId, 'Сессии уже нет.', true);
      return sendWith(chatId, threadId,
        `Точно удалить «${(rec.title || 'сессия').slice(0, 60)}»?\nЭто второе подтверждение — вернуть можно только из архива.`,
        { inline_keyboard: [[{ text: '✅ Да, удалить', callback_data: 'del:yes' }, { text: 'Отмена', callback_data: 'del:no' }]] });
    }
    if (String(cb.data) === 'del:yes') {
      if (!rec || !rec.sessionId) return send(chatId, threadId, 'Сессии уже нет.', true);
      try {
        await getApi().then((api) => api.call('workspace/archiveSession', { request: { sessionId: rec.sessionId, stopActivity: true } }));
      } catch (e) { return send(chatId, threadId, 'Не смог архивировать: ' + e.message, true); }
      bindingModel.unbind(chatId, threadId);
      watchers.sync();
      return send(chatId, threadId, '🗑 Сессия в архиве, тема отвязана. Вернуть можно из списка «Архив».', true);
    }
    return;
  }
  if (String(cb.data || '').startsWith('sync:')) {
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if (String(cb.data) === 'sync:cancel') return send(chatId, threadId, 'Отменил.', true);
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    // Сессия получает тему в группе своей области (T-215), а не в том чате,
    // где нажали кнопку: иначе crypto-сессия попала бы в основную группу.
    const rows = await unmappedSessions(null, 5);
    if (!rows.length) return send(chatId, threadId, 'Нечего создавать.', true);
    const made = [];
    const errors = [];
    for (const r of rows) {
      const res = await createTopicForSession(r);
      if (res.ok) made.push(res);
      else errors.push(String(res.error || 'create failed'));
    }
    if (made.length) watchers.sync();
    if (!made.length) return send(chatId, threadId, syncFailureText(errors), true);
    const byGroup = new Map();
    for (const res of made) {
      const label = groupLabelOfChat(res.chatId) || String(res.chatId);
      byGroup.set(label, (byGroup.get(label) || 0) + 1);
    }
    const where = [...byGroup.entries()].map(([label, n]) => `${label}: ${n}`).join(', ');
    return send(chatId, threadId, `📂 Создал тем: ${made.length} (${where})`, true);
  }
  if (String(cb.data || '').startsWith('pick:')) {
    const sessionId = String(cb.data).slice(5);
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const res = await openSessionById(chatId, threadId, sessionId, { move: true });
    if (!res.ok) {
      if (res.error === 'protected') return send(chatId, threadId, SERVICE_TOPIC_BIND_HINT, true);
      if (res.error === 'already-bound') return send(chatId, threadId, 'Эта сессия уже привязана к другой теме. Используйте /rebind.', true);
      return send(chatId, threadId, 'Не смог привязать выбранную сессию: ' + (res.message || res.error), true);
    }
    return send(chatId, threadId, `Тема привязана к сессии «${res.topicName}». Ответы видны и здесь, и в вебе.`, true);
  }
  if (String(cb.data || '').startsWith('vn:')) {
    const vkey = `${chatId}:${threadId || 0}`;
    const draft = state.voiceDraft && state.voiceDraft[vkey];
    const action = String(cb.data).slice(3);
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    if (action === 'cancel') {
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return send(chatId, threadId, 'Отменил.', true);
    }
    if (!draft || draft.kind !== 'note') return send(chatId, threadId, 'Черновик заметки уже неактуален — запишите заново.', true);
    if (action === 'edit') {
      state.voiceDraft[vkey].editing = 'note';
      save();
      return send(chatId, threadId, 'Пришлите исправленный текст заметки одним сообщением.', true);
    }
    if (action === 'save') {
      const res = notes.appendNote({ text: draft.text, chatId, threadId, source: 'telegram-voice' });
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return send(chatId, threadId, res.ok ? '📝 Заметка сохранена. Последние: /note list' : 'Не смог сохранить: ' + res.error, true);
    }
    return;
  }
  if (String(cb.data || '').startsWith('vc:')) {
    const vkey = `${chatId}:${threadId}`;
    const draft = state.voiceDraft && state.voiceDraft[vkey];
    const action = String(cb.data).slice(3);
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if (action === 'cancel') {
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return send(chatId, threadId, 'Отменил.', true);
    }
    if (action === 'again') return send(chatId, threadId, 'Запишите голосовое ещё раз.', true);
    if (!draft) return send(chatId, threadId, 'Черновик уже неактуален — запишите заново.', true);
    if (action === 'send') {
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return schedule(chatId, threadId, draft.text, cb.message);
    }
    if (action === 'edit') {
      state.voiceDraft[vkey].editing = true;
      save();
      return send(chatId, threadId, 'Пришлите исправленный текст одним сообщением.', true);
    }
    return;
  }
  if (String(cb.data || '').startsWith('act:')) {
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') {
      return send(chatId, threadId, 'Действия доступны только владельцу.', true);
    }
    const [, action, target] = String(cb.data).split(':');
    try {
      await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    } catch {}
    if (action === 'cancel') return send(chatId, threadId, 'Отменил.', true);
    try {
      const out = action === 'restart' ? await restartContainer(target) : await updateStack(target);
      return send(chatId, threadId, out, true);
    } catch (e) {
      return send(chatId, threadId, 'Не получилось: ' + e.message, true);
    }
  }
  if (String(cb.data || '').startsWith('bd:')) {
    // Действия экрана /bindings: сверить, снять привязку, алиас, перенос на сессию.
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') {
      return send(chatId, threadId, 'Действия доступны только владельцу.', true);
    }
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    const action = String(cb.data).slice(3);
    if (action === 'sync') {
      try {
        const s = await reconcileOnce();
        return send(chatId, threadId, summaryText(s), true);
      } catch (e) { return send(chatId, threadId, 'Не смог сверить: ' + e.message, true); }
    }
    if (action === 'unbind-here') {
      const cur = bindingModel.get(chatId, threadId);
      if (!cur) return send(chatId, threadId, 'В этой теме нет привязки.', true);
      bindingModel.unbind(chatId, threadId);
      watchers.sync();
      return send(chatId, threadId, '🔗 Привязка снята. Сессия осталась в вебе.', true);
    }
    if (action.startsWith('unbind:')) {
      const target = Number(action.slice(7)) || 0;
      if (!bindingModel.get(chatId, target)) return send(chatId, threadId, 'У этой темы уже нет привязки.', true);
      bindingModel.unbind(chatId, target);
      watchers.sync();
      return send(chatId, threadId, `🔗 Снял привязку с ${target ? '#' + target : 'General'}.`, true);
    }
    if (action === 'alias') {
      const cur = bindingModel.get(chatId, threadId);
      if (!cur || !cur.sessionId) return send(chatId, threadId, 'В этой теме нет сессии — напишите задачу или /open.', true);
      if (isServiceTopic(cur, chatId, threadId, TOPIC_ALIASES)) return send(chatId, threadId, 'Служебную тему не трогаю.', true);
      const name = `${(cur.topicName || topicName(cur.area || WORKDIR, cur.title || 'сессия')).slice(0, 100)} · alias`;
      const created = await tg('createForumTopic', { chat_id: chatId, name: name.slice(0, 128) });
      if (!created.ok || !created.result) return send(chatId, threadId, 'Не смог создать тему: ' + (created.description || 'нет прав'), true);
      const nt = created.result.message_thread_id;
      const bound = bindingModel.bind({
        chatId, threadId: nt, sessionId: cur.sessionId, title: cur.title || '',
        area: cur.area || '', topicName: name, alias: true,
      });
      if (!bound.ok) {
        await tg('deleteForumTopic', { chat_id: chatId, message_thread_id: nt });
        return send(chatId, threadId, 'Не смог привязать алиас: ' + (bound.error || 'ошибка'), true);
      }
      watchers.sync();
      await send(chatId, nt, '🔗 Тема-алиас: реплики из веба дублируются сюда и в основную. Это та же сессия.', false);
      return send(chatId, threadId, '🔗 Создал тему-алиас.', true);
    }
    if (action.startsWith('to:')) {
      if (isServiceTopic(bindingModel.get(chatId, threadId), chatId, threadId, TOPIC_ALIASES)) {
        return send(chatId, threadId, SERVICE_TOPIC_BIND_HINT, true);
      }
      const res = await openSessionById(chatId, threadId, action.slice(3), { move: true });
      if (!res.ok) {
        if (res.error === 'protected') return send(chatId, threadId, SERVICE_TOPIC_BIND_HINT, true);
        return send(chatId, threadId, 'Не смог привязать: ' + (res.message || res.error || 'ошибка'), true);
      }
      return send(chatId, threadId, `🔗 Тема привязана к сессии «${res.topicName}».`, true);
    }
    return send(chatId, threadId, 'Не знаю такое действие.', true);
  }
  if (String(cb.data || '').startsWith('h:')) {
    return handleCommand('/' + String(cb.data).slice(2), '', chatId, threadId,
      roleOf(cb.from && cb.from.id) || 'owner', cbUser);
  }
  // Вопрос из DSH через плагин @stratum/question-telegram: шаги, варианты, мультивыбор.
  if (String(cb.data || '').startsWith('q:')) {
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') {
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Отвечать может только владелец' });
    }
    return questions.handleQuestionCallback(cb);
  }
  if (String(cb.data || '').startsWith('qa:')) {
    const key = `${chatId}:${threadId}`;
    const pending = state.pendingQuestion && state.pendingQuestion[key];
    const q = pending && pending.questions && pending.questions[0];
    const val = String(cb.data).slice(3);
    if (!pending || !q) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Вопрос уже неактуален' });
    if (val === 'skip') return answerPendingQuestion(key, chatId, threadId, { selected: [] });
    const idx = Number(val);
    const label = q.options && q.options[idx] && q.options[idx].label;
    return answerPendingQuestion(key, chatId, threadId, { selected: label ? [label] : [] });
  }
  if (String(cb.data || '').startsWith('tag:')) {
    return handleTagCallback(cb, chatId, threadId, roleOf(cb.from && cb.from.id) || 'owner');
  }
  if (String(cb.data || '').startsWith('rg:')) {
    return handleRegistryCallback(cb, chatId);
  }
  if (String(cb.data || '').startsWith('tp:')) {
    return handleTopicsCallback(cb, chatId, threadId, roleOf(cb.from && cb.from.id) || 'owner');
  }
  if (String(cb.data || '').startsWith('dash:')) {
    return handleDashboardCallback(cb, chatId, threadId, roleOf(cb.from && cb.from.id) || 'owner');
  }
  if (cb.data === 'status') return send(chatId, threadId, await statusText(), true);
  if (cb.data === 'logs') return send(chatId, threadId, 'Логи: https://core.offlinenet.io', true);
  if (cb.data === 'stop') {
    const res = await stopTurn(chatId, threadId);
    return send(chatId, threadId, res.text, true);
  }
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  if (!ALLOWED.includes(String(chatId))) return;
  // /id отвечает до проверки белого списка: человек узнаёт свой id, доступа это не даёт.
  if ((msg.text || '').trim().toLowerCase().startsWith('/id')) {
    const uname = msg.from && msg.from.username ? '@' + msg.from.username : '(без username)';
    return send(chatId, msg.message_thread_id || 0, `Ваш user id: \`${msg.from.id}\` ${uname}\nЧат: \`${chatId}\``, false);
  }
  const userId = msg.from && msg.from.id ? String(msg.from.id) : '';
  if (!roleOf(userId)) {
    console.error(`отказ: user ${userId}${msg.from && msg.from.username ? ' (@' + msg.from.username + ')' : ''} пишет в разрешённый чат ${chatId}`);
    // В группе отвечаем только этому человеку: чужие не должны видеть и нашу реакцию.
    if (chatId > 0) send(chatId, 0, 'Нет доступа.');
    else sendEphemeral({ chatId, threadId: msg.message_thread_id || 0, userId, text: 'Нет доступа: вас нет в списке ALLOWED_USERS. Пришлите владельцу свой /id.', reason: 'no-access' });
    return;
  }
  const threadId = msg.message_thread_id || 0;

  // Тема закрыта автоматикой (сессия в архиве): задачу не запускаем, подсказываем /open
  // (T-127). Команды проходят — /open и /archive_sync должны работать и в закрытой теме.
  const rawTaskText = (msg.text || msg.caption || '').trim();
  if (!rawTaskText.startsWith('/') && archiveSync.isClosedRecord(bindingModel.get(chatId, threadId))) {
    // Подсказка автору, а не в тему: в архиве она не должна висеть для всех.
    return sendEphemeral({ chatId, threadId, userId, text: archiveSync.CLOSED_TOPIC_TEXT, reason: 'closed-topic' });
  }

  // Служебная тема (Входящие, поток-адресат из TOPIC_ALIASES) — не место для задач:
  // отвечаем автору до STT и скачивания вложений, сессию не заводим (P2, 12.12).
  // Команды проходят: /new, /alerts, /open и остальные должны работать и здесь.
  if (!rawTaskText.startsWith('/') && isServiceTopic(bindingModel.get(chatId, threadId), chatId, threadId, TOPIC_ALIASES)) {
    return sendEphemeral({ chatId, threadId, userId, text: SERVICE_TOPIC_HINT, reason: 'service-topic' });
  }

  if (msg.voice && msg.voice.file_id) {
    if ((roleOf(msg.from && msg.from.id) || 'owner') !== 'owner') {
      return sendEphemeral({ chatId, threadId, userId, text: 'Ваша роль — только чтение.', reason: 'viewer-voice' });
    }
    let text = '';
    try { text = await transcribeVoice(msg.voice.file_id); }
    catch (e) { return send(chatId, threadId, 'Не смог распознать голосовое: ' + e.message, true); }
    if (!text) return send(chatId, threadId, '🎙 Не разобрал речь — попробуйте ещё раз или напишите текстом.', true);
    // Черновик: сначала показываем распознанное и ждём подтверждения —
    // распознавание ошибается, а задача уходит агенту надолго.
    state.voiceDraft = state.voiceDraft || {};
    const vkey = `${chatId}:${threadId || 0}`;
    const captionCmd = String(msg.caption || '').trim();
    if (/^\/note(@[A-Za-z0-9_]+)?(\s|$)/i.test(captionCmd)) {
      state.voiceDraft[vkey] = { text, at: Date.now(), kind: 'note' };
      save();
      return sendWith(chatId, threadId,
        `📝 Черновик заметки (голос):\n\n«${text}»\n\nСохранить заметку?`,
        { inline_keyboard: [
          [{ text: '✅ Сохранить заметку', callback_data: 'vn:save' }, { text: '✏️ Исправить', callback_data: 'vn:edit' }],
          [{ text: '❌ Отмена', callback_data: 'vn:cancel' }],
        ] });
    }
    state.voiceDraft[vkey] = { text, at: Date.now() };
    save();
    return sendWith(chatId, threadId,
      `🎙 Распознал:\n\n«${text}»\n\nОтправить агенту или поправить?`,
      { inline_keyboard: [
        [{ text: '✅ Отправить', callback_data: 'vc:send' }, { text: '✏️ Исправить', callback_data: 'vc:edit' }],
        [{ text: '🎙 Перезаписать', callback_data: 'vc:again' }, { text: '❌ Отмена', callback_data: 'vc:cancel' }],
      ] });
  }

  if (msg.photo && msg.photo.length) {
    const best = msg.photo[msg.photo.length - 1];
    const saved = await downloadPhoto(best.file_id, chatId, threadId);
    if (!saved) return send(chatId, threadId, 'Не смог скачать изображение.', true);
    const caption = (msg.caption || '').trim();
    // Ссылка на файл — кликабельная в вебе и в теме (паритет ссылок), путь — для агента.
    const rel = relPath(saved);
    const label = rel.split('/').pop();
    return schedule(chatId, threadId, `${caption}\n\n[📷 ${label}](${rel})`.trim(), msg);
  }

  if (msg.document) {
    if ((roleOf(msg.from && msg.from.id) || 'owner') !== 'owner') {
      return send(chatId, threadId, 'Ваша роль — только чтение.', true);
    }
    // Тип и размер проверяются до скачивания (см. lib/media.js).
    const res = await downloadDocument(msg.document);
    if (!res.ok) return send(chatId, threadId, '📎 ' + res.error, true);
    const caption = (msg.caption || '').trim();
    const name = msg.document.file_name || 'файл';
    const rel = relPath(res.path);
    return schedule(chatId, threadId, `${caption}\n\n[📎 ${name}](${rel})`.trim(), msg);
  }

  const text = (msg.text || msg.caption || '').trim();
  if (!text) return;

  const role = roleOf(msg.from && msg.from.id) || 'owner';
  if (text.startsWith('/')) {
    const [cmd, ...rest] = text.split(/\s+/);
    return handleCommand(cmd.toLowerCase().split('@')[0], rest.join(' '), chatId, threadId, role, userId);
  }
  // Индекс сообщений (задание 2): явные хэштеги того, что бот видел в теме.
  // Никакого чтения истории: только это сообщение и только если оно разрешено выше.
  try {
    tagIndex.record({
      chatId, threadId, messageId: msg.message_id,
      sessionId: (bindingModel.get(chatId, threadId) || {}).sessionId || '',
      ts: msg.date ? msg.date * 1000 : Date.now(), text, source: 'tg',
    });
    tagsModel.noteSource(chatId, threadId, 'tg');
  } catch (e) { console.error('tag-index:', e.message); }
  if (role !== 'owner') {
    return send(chatId, threadId, 'Ваша роль — только чтение: задачи агенту недоступны.', true);
  }
  // Правка распознанного голосового: следующий текст — это исправленная версия.
  const vkeyEdit = `${chatId}:${threadId || 0}`;
  const draft = state.voiceDraft && state.voiceDraft[vkeyEdit];
  if (draft && draft.editing) {
    delete state.voiceDraft[vkeyEdit];
    save();
    if (draft.editing === 'note') {
      const res = notes.appendNote({ text, chatId, threadId, source: 'telegram-voice-edit' });
      return send(chatId, threadId, res.ok ? '📝 Заметка сохранена. Последние: /note list' : 'Не смог сохранить: ' + res.error, true);
    }
    await send(chatId, threadId, `🎙 Принял правку: «${text.slice(0, 300)}»`, false);
    return schedule(chatId, threadId, text, msg);
  }
  // Если в теме висит вопрос из DSH — текст или номер варианта считается ответом.
  if (questions.takeQuestionText(chatId, threadId, text)) return;
  // Если агент ждёт ответа на свой вопрос — текст считается ответом, а не новой задачей.
  const pendingKey = `${chatId}:${threadId || 0}`;
  if (state.pendingQuestion && state.pendingQuestion[pendingKey]) {
    await answerPendingQuestion(pendingKey, chatId, threadId, { selected: [], custom: text });
    return;
  }
  return schedule(chatId, threadId, text, msg);
}

/**
 * Бот вошёл в группу (или его права изменились): если у чата включены темы,
 * #General получает постоянную сессию — так же, как при старте бота.
 * Чужие чаты не трогаем: сессия создаётся только для ALLOWED_CHATS.
 */
async function handleChatMember(update) {
  const chat = (update && update.chat) || {};
  const id = Number(chat.id) || 0;
  if (!id || id > 0) return;                                  // личка — не наш случай
  if (!ALLOWED.includes(String(id))) return;
  const status = String((update.new_chat_member && update.new_chat_member.status) || '');
  if (status !== 'member' && status !== 'administrator') return;
  try { await ensureGeneralBinding([id]); }
  catch (e) { console.error('general: вход в группу:', e.message); }
}

/**
 * Почему не создались темы: лимит Telegram (429), нет прав или иное.
 * Раньше любая неудача говорила «проверьте права» — и лимит врал про права.
 * @param {string[]} errors описания ошибок createForumTopic
 * @returns {string}
 */
function syncFailureText(errors) {
  const text = (Array.isArray(errors) ? errors : []).map(String).join(' | ');
  if (/429|retry[ _-]?after|too many requests/i.test(text)) {
    return 'Telegram ограничил частоту создания тем (лимит 429) — попробуйте позже.';
  }
  if (/right|админ|not enough|CHAT_ADMIN|CHAT_WRITE_FORBIDDEN/i.test(text)) {
    return 'Не получилось создать темы — проверьте права бота в целевой группе.';
  }
  return 'Не получилось создать темы — причина в логе бота.';
}

module.exports = { handleMessage, handleCallback, handleChatMember, answerPendingQuestion, syncFailureText };
