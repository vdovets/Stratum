/**
 * @file src/features/general.js
 * @role Автопривязка темы #General (threadId 0) к постоянной сессии: старт бота и вход в группу.
 * @exports createGeneralBinder, ensureGeneralBinding, ensureGeneralChat, groupChats, GENERAL_LABEL
 * @uses bindings, areas, config
 * @invariants Одна привязка на чат; повторный вызов не создаёт вторую сессию и не перепривязывает;
 *             в группах без тем (is_forum=false) и в личке ничего не делает; создание — под замком по чату.
 */
'use strict';
const bindings = require('./bindings');
const { topicName } = require('../lib/areas');
const { WORKDIR, ALLOWED } = require('../config');

const GENERAL_LABEL = 'General';

/** Чаты-группы из настроек: только у них threadId=0 — это тема #General, а не личка. */
function groupChats(allowed = ALLOWED) {
  return (allowed || []).map(String).filter((id) => id.startsWith('-')).map(Number);
}

/**
 * Создать привязыватель General с инжектируемыми зависимостями (тесты — без сети).
 * @param {{bindings?:object, workdir?:string, isForum?:Function, createSession?:Function, log?:object}} options
 */
function createGeneralBinder(options = {}) {
  const model = options.bindings || bindings;
  const workdir = options.workdir || WORKDIR;
  const log = options.log || console;
  // Темы включены — свойство чата, а не догадка: у обычной группы threadId 0 значит «чат целиком»,
  // и там работает прежняя логика (одна сессия на чат без записи в bindings).
  const isForum = options.isForum || (async (chatId) => {
    const { tg } = require('../lib/telegram');
    const res = await tg('getChat', { chat_id: chatId });
    return Boolean(res && res.ok && res.result && res.result.is_forum === true);
  });
  const createSession = options.createSession || (async ({ cwd }) => {
    const { getApi } = require('../dsh/client');
    const api = await getApi();
    let workspaceId = '';
    if (typeof api.call === 'function') {
      try {
        const ws = await api.call('workspace/create', { request: { path: cwd } });
        workspaceId = (ws && ws.workspace && ws.workspace.workspaceId) || (ws && ws.workspaceId) || '';
      } catch (e) {
        console.log('general: workspace/create не удался, создаю сессию по cwd:', e.message);
      }
    }
    const created = await api.createSession(workspaceId ? { workspaceId } : { cwd });
    return created && (created.sessionId || created);
  });

  // Замок по чату: старт бота и первое сообщение могут прийти одновременно.
  const inflight = new Map();

  function hasBinding(chatId) {
    return Boolean(model.getByKey(model.keyOf(chatId, 0)));
  }

  async function create(chatId) {
    if (hasBinding(chatId)) return { chatId, created: false, reason: 'exists' };
    let forum = false;
    try { forum = await isForum(chatId); }
    catch (e) { return { chatId, created: false, reason: 'no-topics', error: e.message }; }
    if (!forum) return { chatId, created: false, reason: 'no-topics' };
    // Пока спрашивали getChat, привязку мог создать ход из Telegram — тогда не дублируем.
    if (hasBinding(chatId)) return { chatId, created: false, reason: 'exists' };

    let sessionId = '';
    try { sessionId = String((await createSession({ cwd: workdir })) || ''); }
    catch (e) {
      if (typeof log.error === 'function') log.error(`general: General не привязан (${chatId}): ${e.message}`);
      return { chatId, created: false, reason: 'error', error: e.message };
    }
    if (!sessionId) {
      if (typeof log.error === 'function') log.error(`general: General не привязан (${chatId}): пустой id сессии`);
      return { chatId, created: false, reason: 'error', error: 'no-session' };
    }

    const bound = model.bind({
      chatId, threadId: 0, sessionId,
      title: topicName(workdir, GENERAL_LABEL), area: workdir,
    });
    if (!bound.ok) {
      if (typeof log.error === 'function') log.error(`general: General не привязан (${chatId}): ${bound.error}`);
      return { chatId, created: false, reason: 'error', error: bound.error };
    }
    log.log(`general: сессия ${sessionId} создана и привязана к General`);
    return { chatId, created: true, sessionId };
  }

  async function ensureOne(chatId) {
    const id = Number(chatId);
    if (!id) return { chatId: id, created: false, reason: 'no-chat' };
    if (hasBinding(id)) return { chatId: id, created: false, reason: 'exists' };
    if (inflight.has(id)) return inflight.get(id);
    const job = create(id);
    inflight.set(id, job);
    try { return await job; } finally { inflight.delete(id); }
  }

  /** Привязка для набора чатов (по умолчанию — все группы из ALLOWED_CHATS). */
  async function ensure(chatIds = groupChats()) {
    const created = [];
    const skipped = [];
    for (const chatId of chatIds) {
      const res = await ensureOne(chatId);
      (res.created ? created : skipped).push(res);
    }
    return { created, skipped };
  }

  return { ensure, ensureOne };
}

const defaultBinder = createGeneralBinder();

module.exports = {
  createGeneralBinder,
  ensureGeneralBinding: (chatIds) => defaultBinder.ensure(chatIds),
  ensureGeneralChat: (chatId) => defaultBinder.ensureOne(chatId),
  groupChats,
  GENERAL_LABEL,
};
