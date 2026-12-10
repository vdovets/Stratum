/**
 * @file src/dsh/api.js
 * @role Низкоуровневый клиент внутреннего API dsh web: unary-вызовы и потоковый мультиплексер.
 * @exports createDshApi, authenticate, unary, sessionItems, muxUrl, cookieFromSetCookie
 * @uses —
 * @invariants Не знает про Telegram и состояние бота; токен живёт только в памяти.
 */
// Тонкий клиент API процесса `dsh web` (см. docs/decisions/0003-bot-thin-client.md).
//
// Транспорт:
//   • unary-вызовы — POST <base>/api/<namespace>/<method>, конверт
//     { type: 'client-request', rpcId, method, payload: { args } };
//   • потоки (follow, observeEvent, …) — WebSocket <ws>/api/remote.mux,
//     кадры { type:'open', streamId, endpoint, payload:{ args } } →
//     { type:'ready' } → { type:'item', value } → { type:'end' | 'error' }.
//
// Аутентификация: launch-токен из строки запуска обменивается на cookie
// (GET <base>/?token=…), дальше cookie идёт в заголовке Cookie каждой команды.
'use strict';

const CHANNEL = '/api';
const MUX = '/api/remote.mux';
const DEFAULT_TIMEOUT = 30000;

/** Собрать заголовки с cookie. */
function jsonHeaders(cookie) {
  const h = { 'content-type': 'application/json' };
  if (cookie) h.cookie = cookie;
  return h;
}

/** Достать cookie из ответа обмена токена (Set-Cookie → 'name=value'). */
function cookieFromSetCookie(setCookie) {
  if (!setCookie) return '';
  return String(setCookie).split(';')[0].trim();
}

/** http(s) → ws(s) и путь мультиплексера. */
function muxUrl(baseUrl) {
  const u = new URL(baseUrl);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = MUX;
  u.search = '';
  return u.toString();
}

/**
 * Один unary-вызов конверта dsh: `{ type:'client-request', rpcId, method, payload:{ args } }`.
 * Возвращает HTTP-статус как есть и НЕ бросает на не-2xx: бывают проверки, где
 * статус — сам ответ (cookie до/после рестарта `dsh`: 200 жив, 401 нет).
 * `call()` строится на нём, чтобы конверт собирался в одном месте.
 * @param {{baseUrl:string, cookie:string, endpoint:string, args?:object, timeoutMs?:number, fetchImpl?:Function}} options
 * @returns {Promise<{status:number, ok:boolean, type?:string, value?:any, result?:object, error?:object, text?:string}>}
 */
let unarySeq = 0;

async function unary({ baseUrl, cookie, endpoint, args = {}, timeoutMs = DEFAULT_TIMEOUT, fetchImpl = fetch }) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const res = await fetchImpl(`${base}${CHANNEL}/${endpoint}`, {
    method: 'POST',
    headers: jsonHeaders(cookie),
    body: JSON.stringify({ type: 'client-request', rpcId: `u${++unarySeq}`, method: endpoint, payload: { args } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text().catch(() => '');
  if (!res.ok) return { status: res.status, ok: false, text };
  let body;
  try { body = JSON.parse(text); } catch { return { status: res.status, ok: false, text }; }
  const type = body && body.type;
  const result = (body && body.result) || {};
  if (type !== 'server-response' || result.ok === false) {
    return { status: res.status, ok: false, type, error: result.error, text, result };
  }
  return { status: res.status, ok: true, type, value: result.value, result };
}

/** Список сессий из значения `session/list`; форма чужая — пустой список, а не падение. */
function sessionItems(value) {
  return value && Array.isArray(value.items) ? value.items : [];
}

/**
 * Обменять launch-токен на cookie.
 * @param {{baseUrl:string, token:string, fetchImpl?:Function}} options
 * @returns {Promise<string>} cookie
 */
async function authenticate({ baseUrl, token, fetchImpl = fetch }) {
  const url = new URL(baseUrl);
  url.searchParams.set('token', token);
  const res = await fetchImpl(url, { method: 'GET', redirect: 'manual' });
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie().join('; ') : res.headers.get('set-cookie');
  const cookie = cookieFromSetCookie(setCookie);
  if (!cookie) {
    throw new Error(`токен не принят: HTTP ${res.status}, Set-Cookie отсутствует`);
  }
  return cookie;
}

/**
 * Создать клиент.
 * @param {{baseUrl:string, cookie:string, timeoutMs?:number, fetchImpl?:Function}} options
 */
function createDshApi({ baseUrl, cookie, timeoutMs = DEFAULT_TIMEOUT }) {
  const base = baseUrl.replace(/\/+$/, '');
  let rpcSeq = 0;

  /** Один unary-вызов; возвращает value или бросает ошибку бизнес-уровня. */
  async function call(endpoint, args = {}) {
    const res = await unary({ baseUrl: base, cookie, endpoint, args, timeoutMs });
    if (res.status !== 200) throw new Error(`${endpoint}: HTTP ${res.status} ${res.text || ''}`.trim());
    if (res.type !== 'server-response') throw new Error(`${endpoint}: неожиданный ответ ${res.type}`);
    if (res.error) {
      const err = res.error;
      const e = new Error(`${endpoint}: ${err.code || 'error'} — ${err.message || 'без текста'}`);
      e.code = err.code;
      e.details = err.details;
      throw e;
    }
    return res.value;
  }
  /**
   * Потоковый вызов. onFrame получает каждый кадр 'item'.
   * Возвращает promис, который завершается на 'end' или бросает на 'error'.
   */
  function stream(endpoint, args, { onFrame, onReady, signal, timeoutMs: streamTimeoutMs } = {}) {
    return new Promise((resolve, reject) => {
      const streamId = `s${++rpcSeq}`;
      const ws = new WebSocket(muxUrl(base), { headers: { cookie } });
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch {}
        fn(value);
      };
      const timer = setTimeout(() => finish(reject, new Error(`${endpoint}: таймаут потока`)), streamTimeoutMs || timeoutMs);
      if (signal) {
        if (signal.aborted) return finish(reject, new Error('aborted'));
        signal.addEventListener('abort', () => {
          try { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'cancel', streamId })); } catch {}
          finish(reject, new Error('aborted'));
        }, { once: true });
      }
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'open', streamId, endpoint, payload: { args } }));
      };
      ws.onmessage = (ev) => {
        let frame;
        try { frame = JSON.parse(String(ev.data)); } catch { return; }
        if (frame.type === 'ready') {
          try { onReady && onReady(); } catch (e) { finish(reject, e); }
          return;
        }
        if (frame.type === 'item') {
          try { onFrame && onFrame(frame.value); } catch (e) { finish(reject, e); }
          return;
        }
        if (frame.type === 'end') return finish(resolve, undefined);
        if (frame.type === 'error') {
          const err = frame.error || {};
          const e = new Error(`${endpoint}: ${err.code || 'error'} — ${err.message || ''}`);
          e.code = err.code;
          return finish(reject, e);
        }
      };
      ws.onerror = () => finish(reject, new Error(`${endpoint}: ошибка WebSocket`));
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (!settled) finish(resolve, { closed: true, code: ev.code });
      };
      ws.addEventListener('close', () => clearTimeout(timer), { once: true });
    });
  }

  // --- удобные обёртки под сессии -------------------------------------------

  const listSessions = () => call('session/list', { _request: {} });
  const state = (sessionId) => call('session/state', { request: { sessionId } });
  const createSession = (request) => call('session/create', { request });
  const cancel = (sessionId) => call('session/cancel', { request: { sessionId } });
  const rename = (sessionId, title) => call('session/rename', { request: { sessionId, title } });
  const prompt = ({ sessionId, requestId, text, mode = 'queue', clientTimeZone }) =>
    call('session/prompt', {
      request: {
        requestId,
        sessionId,
        mode,
        content: [{ type: 'text', text }],
        ...(clientTimeZone ? { clientTimeZone } : {}),
      },
    });
  const follow = (address, onFrame, options = {}) =>
    stream('session/follow', { request: { address, ...(options.request || {}) } }, { ...options, onFrame });
  const events = (request, options = {}) => call('session/events', { request });
  // Ответ на ask_user_question: { answers: [{ id, selected: [], custom? }] }
  const answerQuestion = (sessionId, callId, answer) =>
    call('userQuestions/answer', { agentId: sessionId, callId, answer });
  // Каталог моделей и выбор модели для сессии.
  const modelCatalog = () => call('session/modelCatalog', {});
  const selectModel = (sessionId, selection) =>
    call('session/selectModel', { request: { sessionId, ...selection } });

  return {
    baseUrl: base,
    call, stream,
    listSessions, state, createSession, cancel, rename, prompt, follow, events, answerQuestion,
    modelCatalog, selectModel,
    address: (sessionId) => ({ kind: 'session', sessionId }),
  };
}

module.exports = { createDshApi, authenticate, unary, sessionItems, muxUrl, cookieFromSetCookie };
