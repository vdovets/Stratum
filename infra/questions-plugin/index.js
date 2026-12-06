// Отвечает на вопросы агента (`ask_user_question`) из Telegram и из веба одновременно.
//
// Запрос `user-questions/request` — это waterfall. Плагин встаёт первым в цепочке
// (`prepend`), поэтому успевает сделать две вещи до того, как решение принято:
//   1) `next()` — отдать запрос дальше, в браузер: в PWA/вебе появляется та же
//      карточка, что и раньше (если вкладка открыта);
//   2) POST в мост `tgbridge:8098/question` — в теме Telegram появляется тот же
//      вопрос кнопками, по шагам 1-2-3.
// Побеждает тот, кто ответил первым: ответ из Telegram возвращается в DSH как
// штатный результат инструмента, ответ из веба — как обычно. Второй канал
// закрывается сам: мост гасит карточку, когда соединение отменяет хост.
//
// Ошибка канала ничего не ломает: нет моста — работает веб; нет вкладки — работает
// бот; нет никого — DSH получает штатный `NO_PROVIDER`, как без плагина.
export const name = 'stratum-question-telegram';
export const inject = [];

import fs from 'node:fs';

const DEFAULT_TRACE = '/tmp/question-plugin.log';
const DEFAULT_ENDPOINT = 'http://tgbridge:8098/question';
const DEFAULT_WAIT_MS = 3_600_000;

/**
 * Строка в журнал маршрута вопросов: по нему видно, куда ушёл запрос и кто ответил.
 * @param {string} line
 * @param {string} path
 */
function trace(line, path = DEFAULT_TRACE) {
  try {
    fs.appendFileSync(path, new Date().toISOString() + ' ' + line + '\n');
  } catch {}
}

/**
 * Идентификатор сессии, которой принадлежит запрос.
 * @param {any} request
 * @returns {string|undefined}
 */
function sessionIdOf(request) {
  const session = request && request.agent && request.agent.session;
  const header = session && session.header;
  const id = (header && header.id) || (session && session.id);
  return typeof id === 'string' && id !== '' ? id : undefined;
}

/**
 * Обернуть обещание в результат без исключения: гонку двух каналов нужно
 * разбирать по факту, а не по try/catch вокруг Promise.race.
 * @template T
 * @param {Promise<T>} promise
 * @param {string} side
 */
function settle(promise, side) {
  return promise.then(
    (value) => ({ side, ok: true, value }),
    (error) => ({ side, ok: false, error }),
  );
}

/**
 * Признак «мост ответил настоящим ответом», а не отказом.
 * @param {any} value
 * @returns {boolean}
 */
function isAnswer(value) {
  return value !== null && typeof value === 'object' && Array.isArray(value.answers);
}

/**
 * @param {any} ctx Cordis-контекст плагина
 * @param {{ endpoint?: string, waitMs?: number, tracePath?: string, fetchImpl?: typeof fetch }} [config]
 */
export function apply(ctx, config = {}) {
  const endpoint = config.endpoint || DEFAULT_ENDPOINT;
  const waitMs = Number(config.waitMs) || DEFAULT_WAIT_MS;
  const tracePath = config.tracePath || DEFAULT_TRACE;
  const fetchImpl = config.fetchImpl || fetch;

  /**
   * Спросить мост и дождаться либо ответа, либо отказа/отмены.
   * @param {any} request
   * @param {AbortSignal} signal
   */
  async function askBridge(request, signal) {
    const sessionId = sessionIdOf(request);
    if (sessionId === undefined) return { unavailable: true };
    const questions = Array.isArray(request.questions) ? request.questions : [];
    if (questions.length === 0) return { unavailable: true };
    trace('request session=' + sessionId.slice(0, 24) + ' questions=' + questions.length, tracePath);
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        callId: request.wait && request.wait.callId,
        questions,
      }),
      signal,
    });
    if (!response.ok) {
      trace('bridge http ' + response.status, tracePath);
      return { unavailable: true };
    }
    const body = await response.json().catch(() => undefined);
    if (!isAnswer(body)) {
      trace('bridge no answer', tracePath);
      return { unavailable: true };
    }
    trace('bridge answer ' + JSON.stringify(body.answers.map((item) => item.id)), tracePath);
    return body;
  }

  ctx.on('user-questions/request', async (request, next) => {
    const sessionId = sessionIdOf(request);
    if (sessionId === undefined) return next();
    if (request.signal !== undefined && request.signal.aborted) return next();

    // 1. Веб получает карточку сразу — это не задерживает его ни на миллисекунду.
    const web = settle(Promise.resolve().then(() => next()), 'web');

    // 2. Telegram: один HTTP-запрос, который висит, пока человек не ответит
    //    в теме, не ответит в вебе (тогда мост отменит соединение) или не истечёт срок.
    const lifetime = new AbortController();
    const abort = () => lifetime.abort(request.signal && request.signal.reason);
    if (request.signal !== undefined) request.signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => lifetime.abort(new Error('question wait timeout')), waitMs);
    const telegram = settle(askBridge(request, lifetime.signal), 'tg');

    const cleanUp = () => {
      clearTimeout(timer);
      if (request.signal !== undefined) request.signal.removeEventListener('abort', abort);
      try {
        lifetime.abort(new Error('question settled'));
      } catch {}
    };

    try {
      const first = await Promise.race([telegram, web]);
      // Ответ из Telegram пришёл первым: он и есть результат инструмента.
      if (first.side === 'tg' && first.ok && isAnswer(first.value)) {
        trace('settled by tg session=' + sessionId.slice(0, 24), tracePath);
        return first.value;
      }
      // Веб ответил первым (или отказал): закрываем вопрос в Telegram и
      // возвращаем ровно то, что сказал веб.
      if (first.side === 'web') {
        cleanUp();
        if (first.ok) {
          trace('settled by web session=' + sessionId.slice(0, 24), tracePath);
          return first.value;
        }
        // Вкладки нет (NO_PROVIDER) — тогда решает Telegram, если ещё может.
        const late = await telegram;
        if (late.ok && isAnswer(late.value)) {
          trace('settled by tg late session=' + sessionId.slice(0, 24), tracePath);
          return late.value;
        }
        throw first.error;
      }
      // Первым пришёл отказ моста (сессия не привязана к теме и т.п.) — ждём веб.
      const webLater = await web;
      if (webLater.ok) return webLater.value;
      throw webLater.error;
    } finally {
      cleanUp();
    }
  }, { prepend: true });
}

export default { name, inject, apply };
