/**
 * @file src/features/watchers.js
 * @role Постоянные слушатели привязанных сессий: реплики из веба → тема Telegram.
 * @exports ensureWatcher, startWatchers
 * @uses client, telegram, text, mirror, store
 * @invariants Один watcher на сессию; при обрыве переподключается; на старте поднимает все привязки.
 */
const { getApi } = require('../dsh/client');
const { send } = require('../lib/telegram');
const { messageText } = require('../lib/text');
const { skipMirror, wasOurPrompt } = require('../lib/mirror');
const { state } = require('../store');


// --- постоянные слушатели привязанных сессий -----------------------------
// Пока тема привязана к сессии, бот держит подписку на её события: реплики,
// набранные в вебе, попадают в тему независимо от того, кто начал ход.
const sessionWatchers = new Map();

function ensureWatcher(sessionId, chatId, threadId) {
  if (!sessionId || !chatId || sessionWatchers.has(sessionId)) return;
  const st = { abort: new AbortController(), seen: new Set() };
  sessionWatchers.set(sessionId, st);
  (async () => {
    let lastSeq = null;
    while (!st.abort.signal.aborted) {
      try {
        const api = await getApi();
        await api.follow(api.address(sessionId), (frame) => {
          if (!frame || typeof frame !== 'object') return;
          if (frame.type === 'snapshot') { if (lastSeq === null) lastSeq = frame.cursor || 0; return; }
          if (frame.type !== 'event') return;
          const ev = frame.event || {};
          if (ev.type !== 'user/message') return;
          const seq = ev.seq || 0;
          if (lastSeq === null) { lastSeq = seq; return; }
          if (seq <= lastSeq) return;
          lastSeq = seq;
          const part = messageText(ev.data);
          if (skipMirror(part) || wasOurPrompt(sessionId, part)) return;
          const id = (ev.data && (ev.data.id || ev.data.messageId)) || ev.seq;
          if (id && st.seen.has(id)) return;
          if (id) { st.seen.add(id); if (st.seen.size > 500) st.seen.clear(); }
          console.log('mirror:', sessionId.slice(0, 16), String(part).slice(0, 60));
          send(chatId, threadId || 0, `👤 (веб) ${String(part).slice(0, 3000)}`, false).catch(() => {});
        }, { signal: st.abort.signal, timeoutMs: 30 * 60 * 1000, request: { activate: true } });
      } catch (e) {
        if (st.abort.signal.aborted) break;
        console.error('watcher:', sessionId.slice(0, 16), e.message);
      }
      if (st.abort.signal.aborted) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();
}

function startWatchers() {
  for (const [key, rec] of Object.entries(state.threads || {})) {
    if (!rec || !rec.sessionId) continue;
    const [chatId, threadId] = String(key).split(':');
    ensureWatcher(rec.sessionId, Number(chatId), Number(threadId) || 0);
  }
}

module.exports = { ensureWatcher, startWatchers };
