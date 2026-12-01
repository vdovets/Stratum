/**
 * @file src/dsh/transport-api.js
 * @role Ход агента через API: подписка на события сессии, prompt, ожидание turn/end, вопросы.
 * @exports runViaApi, sessionMismatch, apiStops, apiAnswers
 * @uses client, watchers, store, text, mirror, config
 * @invariants Один ход — один follow; отмена через session/cancel, а не kill процесса;
 *             после отмены ожидание хода завершается, чтобы очередь не стояла.
 */
const { getApi } = require('./client');
const bindingModel = require('../features/bindings');
const watchers = require('../features/watchers');
const { WORKDIR, API_TURN_TIMEOUT_MS } = require('../config');
const { messageText, chunkText } = require('../lib/text');
const { notePrompt } = require('../lib/mirror');
const apiStops = new Map();   // key -> async () => void (отмена хода через API)
const apiAnswers = new Map(); // key -> async (text) => void (ответ на вопрос агента)



/**
 * Один ход через API: подписка на события сессии → prompt → ожидание turn/end.
 * Отвечает { sid, text, error }. Прогресс отдаётся в onProgress(текст).
 */
function runViaApi(text, sessionId, key, onProgress, onQuestion, onStatus) {
  return new Promise(async (resolve) => {
    let sid = sessionId;
    let committed = '';      // текст из завершённых assistant/message
    let live = '';           // текст из живого потока ассистента
    let error = '';
    let finished = false;
    let baseline = 0;
    let followRef = null;
    const started = Date.now();

    const timer = setTimeout(() => {
      error = error || 'таймаут хода';
      finished = true;
      try { followRef && followRef.abort(); } catch {}
    }, API_TURN_TIMEOUT_MS);

    try {
      const api = await getApi();
      // Область темы (каталог) или WORKDIR по умолчанию: сессия попадает в область,
      // а не в «Разгруппировано».
      const areaPath = (bindingModel.getByKey(key) || {}).area || WORKDIR;
      if (!sid) {
        let workspaceId;
        try {
          const ws = await api.call('workspace/create', { request: { path: areaPath } });
          workspaceId = ws && ws.workspace && ws.workspace.workspaceId;
        } catch (e) { console.error('api: область недоступна:', e.message); }
        const created = await api.createSession(workspaceId ? { workspaceId } : { cwd: areaPath });
        sid = created.sessionId || created;
      }
      // Привязка active сразу после появления сессии: watcher стартует без рестарта (B1).
      const [wChat, wThread] = String(key || '').split(':');
      const bindSession = (sessionId) => {
        if (!wChat) return;
        const bound = bindingModel.bind({
          chatId: Number(wChat), threadId: Number(wThread) || 0,
          sessionId, area: areaPath,
        });
        if (!bound.ok) console.error('api: привязка не создана:', bound.error, bound.conflicts || '');
        watchers.sync();
      };
      bindSession(sid);
      // Ход из Telegram: ответы отправит tasks.js, зеркало их дублировать не должно.
      if (sid) watchers.setTelegramTurn(sid, true);
      // Отмена (/stop) должна освобождать очередь сразу, не дожидаясь turn/end:
      // иначе следующая задача темы стоит до таймаута хода.
      const stopTurn = async () => {
        try { await api.cancel(sid); } catch (e) { console.error('api cancel:', e.message); }
        finished = true;
        try { followRef && followRef.abort(); } catch {}
      };
      if (key) apiStops.set(key, stopTurn);
      // Ответ на вопрос агента: отпускаем заблокированный ход и продолжаем новой
      // репликой. userQuestions/answer для внешнего клиента возвращает false,
      // поэтому используем проверенный обход (см. ночной отчёт).
      let answering = false;
      if (key) apiAnswers.set(key, async (answerText) => {
        answering = true;
        try { await api.cancel(sid); } catch (e) { console.error('api answer cancel:', e.message); }
        await new Promise((r) => setTimeout(r, 1500));
        await sendPrompt(sid, `Ответ на твой вопрос: ${answerText}. Продолжай выполнение.`);
      });

      const controller = new AbortController();
      followRef = controller;

      // follow живёт весь ход: свой таймаут с запасом, и сразу с обработчиком,
      // иначе reject до await убивает процесс (см. инцидент 2026-11-30 утро).
      const followPromise = api.follow(api.address(sid), (frame) => {
        if (!frame || typeof frame !== 'object') return;
        if (frame.type === 'snapshot') { baseline = frame.cursor || 0; return; }
        if (frame.type === 'assistant-stream') {
          const f = frame.frame || {};
          if (f.type === 'chunk') {
            const delta = chunkText(f.chunk);
            if (delta) { live += delta; if (onProgress) onProgress(live); }
          }
          return;
        }
        if (frame.type !== 'event') return;
        const ev = frame.event || {};
        if ((ev.seq || 0) <= baseline) return;
        if (ev.type === 'tool/call' && ev.data && onStatus) {
          onStatus({ step: ev.data.step, tool: ev.data.name });
        }
        if (ev.type === 'tool/call' && ev.data && ev.data.name === 'ask_user_question') {
          try {
            const parsed = typeof ev.data.arguments === 'string' ? JSON.parse(ev.data.arguments) : ev.data.arguments;
            if (onQuestion && parsed && Array.isArray(parsed.questions) && parsed.questions.length) {
              onQuestion({ callId: ev.data.callId, questions: parsed.questions }, sid);
            }
          } catch (err) { console.error('question parse:', err.message); }
        }
        if (ev.type === 'assistant/message') {
          const part = messageText(ev.data);
          if (part) { committed += part; live = ''; if (onProgress) onProgress(committed); }
        } else if (ev.type === 'turn/end') {
          if (answering) { answering = false; } else { finished = true; }
        }
      }, {
        onReady: () => {},
        signal: controller.signal,
        timeoutMs: API_TURN_TIMEOUT_MS + 120000,
      }).catch((e) => {
        if (!finished) console.error('api: поток прервался:', e.message);
      });

      // Подписка открыта (snapshot уже пришёл) — можно отправлять задачу.
      await new Promise((r) => setTimeout(r, 150));
      const sendPrompt = (target, body = text) => (notePrompt(target, body), api.prompt({
        sessionId: target,
        requestId: `tg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        text: body,
        clientTimeZone: 'Europe/Moscow',
      }));
      try {
        await sendPrompt(sid);
      } catch (e) {
        if (!sessionMismatch(e)) throw e;
        // Сессия от другого профиля/владельца: начинаем новую, контекст теряем осознанно.
        console.error('api: сессия не принята, создаю новую:', e.message);
        let workspaceId2;
        try {
          const ws2 = await api.call('workspace/create', { request: { path: WORKDIR } });
          workspaceId2 = ws2 && ws2.workspace && ws2.workspace.workspaceId;
        } catch {}
        const created = await api.createSession(workspaceId2 ? { workspaceId: workspaceId2 } : { cwd: WORKDIR });
        sid = created.sessionId || created;
        if (key) apiStops.set(key, stopTurn);
        bindSession(sid);
        watchers.setTelegramTurn(sid, true);
        await sendPrompt(sid);
        error = 'сессия была от другого профиля — начата новая';
      }

      while (!finished && Date.now() - started < API_TURN_TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, 200));
      }

      try { controller.abort(); } catch {}
      await followPromise.catch(() => {});   // уже с catch, но ждём завершения
    } catch (e) {
      error = error || e.message;
      if (/401|unauthorized/i.test(String(e.message))) { try { await getApi(true); } catch {} }
    } finally {
      clearTimeout(timer);
      if (sid) watchers.setTelegramTurn(sid, false);
      if (key) { apiStops.delete(key); apiAnswers.delete(key); }
    }

    const answer = (committed || live || '').trim();
    resolve({ sid, text: answer, error: finished ? error : (error || 'ход не завершился'), transport: 'api' });
  });
}

/** Ошибка «сессия не подходит этому процессу/профилю». */
function sessionMismatch(err) {
  const msg = String((err && err.message) || '');
  return /runs under agent|preset|ownership|fence|not available/i.test(msg);
}

module.exports = { runViaApi, sessionMismatch, apiStops, apiAnswers };
