/**
 * @file src/features/sessions.js
 * @role Сессии DSH: чтение журнала, список, архивные, непривязанные, авто-синхронизация тем.
 * @exports sessionTitle, allSessions, archivedSessionIds, unmappedReport, unmappedSessions,
 *          autoAreas, autoSyncView, autoSyncCatalog, autoSyncOnce, applyConfiguredAreas, startAutoSync
 * @uses client, telegram, store, bindings, watchers, areas, config
 * @invariants Не создаёт тему дважды; архивные, stale и уже привязанные сессии тем не получают.
 */
const fs = require('fs');
const path = require('path');
const { getApi } = require('../dsh/client');
const { tg, send } = require('../lib/telegram');
const { state, save } = require('../store');
const bindingModel = require('./bindings');
const watchers = require('./watchers');
const { topicName, areaMatches } = require('../lib/areas');
const { isProtectedTopicName } = require('../lib/topics');
const { WORKDIR, AUTO_SYNC_AREAS } = require('../config');
const { groupForArea, primaryChatId, groupLabelOfChat } = require('./groups');
const { createTopic: createTopicWithIcon } = require('./telegram-tools');


// Название сессии DSH лежит в её журнале событием session/title
// (журнал сжат zstd, каталог — по рабочей папке сессии).
function sessionTitle(sessionId) {
  if (!sessionId) return '';
  const zlib = require('node:zlib');
  const root = '/root/.dsh/sessions';
  try {
    for (const bucket of fs.readdirSync(root)) {
      const dir = path.join(root, bucket, sessionId);
      if (!fs.existsSync(dir)) continue;
      const file = fs.readdirSync(dir).find(f => f.endsWith('.jsonl.zstd'));
      if (!file) continue;
      const text = zlib.zstdDecompressSync(fs.readFileSync(path.join(dir, file))).toString('utf8');
      let title = '';
      for (const line of text.split('\n')) {
        if (!line.includes('"session/title"')) continue;
        try {
          const ev = JSON.parse(line);
          if (ev && ev.data && ev.data.title) title = ev.data.title;
        } catch {}
      }
      return title;
    }
  } catch (e) { console.error('sessionTitle:', e.message); }
  return '';
}

// Все сессии DSH из общего журнала (веб и бот живут в одном томе /root/.dsh).
function allSessions() {
  const root = '/root/.dsh/sessions';
  const out = [];
  let buckets = [];
  try { buckets = fs.readdirSync(root); } catch { return out; }
  for (const bucket of buckets) {
    const bdir = path.join(root, bucket);
    let entries = [];
    try { entries = fs.readdirSync(bdir); } catch { continue; }
    for (const id of entries) {
      if (!id.startsWith('session-')) continue;
      const dir = path.join(bdir, id);
      let file = null;
      try { file = fs.readdirSync(dir).find(f => f.endsWith('.jsonl.zstd')); } catch { continue; }
      if (!file) continue;
      let mtime = 0;
      try { mtime = fs.statSync(path.join(dir, file)).mtimeMs; } catch {}
      out.push({ id, mtime, title: sessionTitle(id) });
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

// Сессии, для которых ещё нет темы в этом чате.
// Архивные сессии не должны получать темы: их снимают с полки осознанно.
async function archivedSessionIds() {
  const api = await getApi();
  let ids = [];
  const ac = new AbortController();
  try {
    await api.stream('workspace/follow', {}, {
      timeoutMs: 5000,
      signal: ac.signal,
      onFrame: (f) => {
        if (f && f.type === 'baseline') {
          ids = (f.value && f.value.archivedSessionIds) || [];
          try { ac.abort(); } catch {}
        }
      },
    });
  } catch (e) {
    // Штатное завершение: мы сами обрываем поток после кадра baseline.
    if (e && e.message !== 'aborted') console.error('archive list:', e.message);
  }
  return new Set(ids);
}

// Чистая часть /sync: какие живые сессии ещё не привязаны к темам этого чата.
// Привязанными считаются только active/pending; orphan (мёртвая тема) и stale — нет (B6).
// Сессию со stale-записью не предлагаем как новую тему: сначала /rebind (иначе дубли).
// `chatId == null` — проверять по всем группам: старая тема в другой группе
// считается привязкой, второй темы для той же сессии не создаём (T-215).
function unmappedReport({ items, bindingRows, archived, chatId, limit = 10 }) {
  const bound = new Set();
  const stale = [];
  for (const b of bindingRows || []) {
    if (chatId != null && String(b.chatId) !== String(chatId)) continue;
    if (b.status === 'active' || b.status === 'pending') {
      if (b.sessionId) bound.add(b.sessionId);
    } else if (b.status === 'stale') {
      stale.push(b);
    }
  }
  const archivedSet = archived instanceof Set ? archived : new Set(archived || []);
  const staleIds = new Set(stale.map((b) => b.sessionId).filter(Boolean));
  // Subagent-сессии живут внутри родительской и не имеют своего адреса для follow:
  // тема для них не работает (session/agent-busy), поэтому в кандидаты не попадают.
  const isSubagent = (s) => Boolean(s.parentSessionId)
    || Boolean(s.projections && s.projections.values && s.projections.values.subagent);
  const candidates = (items || [])
    .filter((s) => !isSubagent(s))
    .map((s) => {
      const pv = (s.projections && s.projections.values) || {};
      return {
        sessionId: s.sessionId || s.id,
        title: String(pv.title || s.title || '').trim(),
        cwd: String(s.cwd || pv.workingDirectory || ''),
        running: !!s.running,
      };
    })
    .filter((s) => s.sessionId && s.title
      && !bound.has(s.sessionId) && !archivedSet.has(s.sessionId) && !staleIds.has(s.sessionId))
    .slice(0, limit);
  return { candidates, stale };
}

async function unmappedSessions(chatId, limit = 10) {
  const api = await getApi();
  const list = await api.listSessions();
  const archived = await archivedSessionIds();
  return unmappedReport({ items: list.items || [], bindingRows: bindingModel.list(), archived, chatId, limit }).candidates;
}

// --- авто-синхронизация тем для областей --------------------------------

function autoAreas() { return Array.isArray(state.autoSync) ? state.autoSync : []; }

// Список для человека: области, где уже есть сессии, плюс включённые вручную.
// Нумерация — по одному и тому же отсортированному списку, поэтому номер из
// сообщения и номер для переключения всегда совпадают.
function autoSyncView(catalog, enabled) {
  const on = new Set(enabled || []);
  const all = [...new Set([...(enabled || []), ...(catalog || [])])].sort();
  if (!all.length) return 'Областей пока нет — привяжите сессию или укажите путь.';
  return all.map((area, i) => `${i + 1}. ${area} — ${on.has(area) ? '🟢 вкл' : '⚪ выкл'}`).join('\n');
}

async function autoSyncCatalog() {
  const api = await getApi();
  const list = await api.listSessions();
  const items = Array.isArray(list) ? list : (list.items || []);
  const cwds = items.map((s) => {
    const pv = (s.projections && s.projections.values) || {};
    return String(s.cwd || pv.workingDirectory || '');
  }).filter(Boolean);
  return [...new Set(cwds)].sort();
}

/**
 * Создать тему для сессии в целевой группе её области (T-214…T-216).
 * Группа выбирается по области (`groupForArea`), а не по чату команды: сессия
 * crypto не должна получать тему в основной группе. Ошибка прав (бот не админ)
 * возвращается причиной — уведомление шлёт вызывающий, повторно одна строка.
 * @param {{sessionId:string, title:string, cwd:string}} session
 * @returns {Promise<{ok:boolean, chatId?:number, threadId?:number, name?:string, error?:string}>}
 */
async function createTopicForSession(session) {
  const name = topicName(session.cwd, session.title, session.sessionId || session.id);
  if (isProtectedTopicName(name)) return { ok: false, error: 'protected' };
  const group = groupForArea(session.cwd);
  const chatId = Number(group.chatId) || primaryChatId();
  if (!chatId) return { ok: false, error: 'no-group' };
  // Цвет темы — по области (задание 5): crypto жёлтая, journal фиолетовая.
  const topic = await createTopicWithIcon(chatId, name, { area: session.cwd });
  if (!topic.ok || !topic.result) {
    console.error('topic:', group.name, topic.description);
    return { ok: false, chatId, name, error: String(topic.description || 'create failed') };
  }
  const threadId = topic.result.message_thread_id;
  const bound = bindingModel.bind({
    chatId, threadId, sessionId: session.sessionId,
    title: session.title, area: session.cwd, topicName: name,
  });
  if (!bound.ok) return { ok: false, chatId, threadId, name, error: bound.error };
  await send(chatId, threadId, `🔗 Тема создана для сессии «${name}».
Это тот же разговор, что в вебе.`, false);
  return { ok: true, chatId, threadId, name };
}

// Об одной и той же группе без прав говорим один раз за жизнь процесса:
// авто-синхронизация ходит каждые 2 минуты, и строка на каждую попытку был бы шум.
const warnedGroups = new Set();

function warnGroupOnce(chatId, text) {
  const key = String(chatId);
  if (warnedGroups.has(key)) return;
  warnedGroups.add(key);
  send(primaryChatId(), 0, text, false).catch(() => {});
}

let autoSyncInFlight = null;

/** Один прогон за раз: таймер и вопрос агента не создают тему дважды. */
async function autoSyncOnce(options = {}) {
  if (autoSyncInFlight) return autoSyncInFlight;
  autoSyncInFlight = runAutoSync(options).finally(() => { autoSyncInFlight = null; });
  return autoSyncInFlight;
}

async function runAutoSync({ announce = false } = {}) {
  const areas = autoAreas();
  if (!areas.length || !primaryChatId()) return 0;
  let rows = [];
  try { rows = await unmappedSessions(null, 20); } catch (e) { console.error('autosync:', e.message); return 0; }
  const wanted = rows.filter((r) => areas.some((a) => areaMatches(r.cwd, a)));
  const made = [];
  for (const r of wanted) {
    const res = await createTopicForSession(r);
    if (!res.ok) {
      if (res.chatId && res.error && /right|админ|not enough|CHAT_ADMIN/i.test(res.error)) {
        warnGroupOnce(res.chatId, `⚠️ Не могу создавать темы в группе ${groupLabelOfChat(res.chatId) || res.chatId}: бот не админ или нет права «Управление темами». Темы туда пока не создаются.`);
      }
      continue;
    }
    made.push(res);
  }
  if (made.length) watchers.sync();
  if (announce && !made.length) console.log('autosync: новых сессий нет');
  return made.length;
}

// Области из конфига стека (AUTO_SYNC_AREAS) включаем один раз при старте:
// так «из коробки» уже есть темы, но /sync auto и дальше может их выключать.
function applyConfiguredAreas(areas = AUTO_SYNC_AREAS) {
  const list = (areas || []).filter(Boolean);
  if (!list.length) return 0;
  const current = autoAreas();
  const next = [...new Set([...current, ...list])].sort();
  if (next.length === current.length) return 0;
  state.autoSync = next;
  save();
  return next.length - current.length;
}

function startAutoSync() {
  const added = applyConfiguredAreas();
  if (added) console.log('autosync: области из конфига включены:', AUTO_SYNC_AREAS.join(','));
  setInterval(() => { autoSyncOnce().catch((e) => console.error('autosync:', e.message)); }, 120000);
}

module.exports = { sessionTitle, allSessions, archivedSessionIds, unmappedReport, unmappedSessions, autoAreas, autoSyncView, autoSyncCatalog, autoSyncOnce, createTopicForSession, applyConfiguredAreas, startAutoSync };
