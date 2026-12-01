/**
 * @file src/features/sessions.js
 * @role Сессии DSH: чтение журнала, список, архивные, непривязанные, авто-синхронизация тем.
 * @exports sessionTitle, allSessions, archivedSessionIds, unmappedSessions, autoAreas, autoSyncOnce, startAutoSync
 * @uses client, telegram, store, areas, config
 * @invariants Не создаёт тему дважды; архивные сессии тем не получают.
 */
const fs = require('fs');
const path = require('path');
const { getApi } = require('../dsh/client');
const { tg, send } = require('../lib/telegram');
const { state, save } = require('../store');
const { topicName, areaMatches } = require('../lib/areas');
const { GROUP_ID, WORKDIR } = require('../config');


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
  } catch (e) { console.error('archive list:', e.message); }
  return new Set(ids);
}

async function unmappedSessions(chatId, limit = 10) {
  const api = await getApi();
  const list = await api.listSessions();
  const bound = new Set();
  for (const [k, v] of Object.entries(state.threads || {})) {
    if (k.startsWith(String(chatId) + ':') && v && v.sessionId) bound.add(v.sessionId);
  }
  const archived = await archivedSessionIds();
  return (list.items || [])
    .filter((s) => !bound.has(s.sessionId) && !archived.has(s.sessionId))
    .map((s) => ({
      sessionId: s.sessionId,
      title: String((s.projections && s.projections.values && s.projections.values.title) || '').trim(),
      cwd: String(s.cwd || (s.projections && s.projections.values && s.projections.values.workingDirectory) || ''),
      running: !!s.running,
    }))
    .filter((s) => s.title)
    .slice(0, limit);
}

// --- авто-синхронизация тем для областей --------------------------------

function autoAreas() { return Array.isArray(state.autoSync) ? state.autoSync : []; }

async function autoSyncOnce({ announce = false } = {}) {
  const areas = autoAreas();
  if (!areas.length || !GROUP_ID) return 0;
  let rows = [];
  try { rows = await unmappedSessions(GROUP_ID, 20); } catch (e) { console.error('autosync:', e.message); return 0; }
  const wanted = rows.filter((r) => areas.some((a) => areaMatches(r.cwd, a)));
  let made = 0;
  for (const r of wanted) {
    const name = topicName(r.cwd, r.title);
    const topic = await tg('createForumTopic', { chat_id: GROUP_ID, name });
    if (!topic.ok || !topic.result) { console.error('autosync topic:', topic.description); continue; }
    const tid = topic.result.message_thread_id;
    state.threads[`${GROUP_ID}:${tid}`] = { sessionId: r.sessionId, title: r.title, topicName: name };
    save();
    await send(GROUP_ID, tid, `🔗 Тема создана автоматически для сессии «${name}».\nЭто тот же разговор, что в вебе.`, false);
    made++;
  }
  if (announce && made === 0) console.log('autosync: новых сессий нет');
  return made;
}

function startAutoSync() {
  setInterval(() => { autoSyncOnce().catch((e) => console.error('autosync:', e.message)); }, 120000);
}

module.exports = { sessionTitle, allSessions, archivedSessionIds, unmappedSessions, autoAreas, autoSyncOnce, startAutoSync };
