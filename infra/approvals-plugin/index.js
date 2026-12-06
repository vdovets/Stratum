// Подтверждения DSH в Telegram и в вебе одновременно — «кто ответил первым».
//
// Запрос `approval/request` — waterfall. Плагин встаёт первым в цепочке
// (`prepend: true`), поэтому успевает сделать две вещи до решения:
//   1) `next()` — отдать запрос дальше, в браузер: вкладка показывает карточку
//      с разбором и кнопками, как раньше;
//   2) POST в мост `tgbridge:8098/approval` — в теме появляется та же карточка
//      «Разрешить / Отклонить».
// Побеждает тот, кто ответил первым: ответ Telegram возвращается в DSH как штатный
// исход подтверждения; ответ из веба гасит карточку в теме.
//
// Режим `web-first` (прежнее поведение) оставлен выключателем: сначала веб,
// бот — только если веб ответил `unavailable`.
export const name = 'stratum-approval-telegram';
export const inject = [];

import fs from 'node:fs';

const DEFAULT_TRACE = '/tmp/approval-plugin.log';
const OUTCOMES = ['allowed-once', 'rejected', 'cancelled', 'unavailable'];

/**
 * Строка в журнал маршрута: по нему видно, куда ушёл вопрос и чем кончился.
 * @param {string} line
 * @param {string} path
 */
function trace(line, path = DEFAULT_TRACE) {
  try {
    fs.appendFileSync(path, new Date().toISOString() + ' ' + line + '\n');
  } catch {}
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
 * Признак «мост вернул исход подтверждения», а не отказ.
 * @param {any} body
 * @returns {string|undefined}
 */
function outcomeOf(body) {
  const outcome = body && body.outcome;
  return OUTCOMES.includes(outcome) && outcome !== 'unavailable' ? outcome : undefined;
}

/**
 * @param {any} ctx Cordis-контекст плагина
 * @param {{ endpoint?: string, waitMs?: number, mode?: 'race'|'web-first',
 *           tracePath?: string, fetchImpl?: typeof fetch }} [config]
 */
export function apply(ctx, config = {}) {
  const endpoint = config.endpoint || 'http://tgbridge:8098/approval';
  const waitMs = Number(config.waitMs) || 900000;
  const mode = config.mode === 'web-first' ? 'web-first' : 'race';
  const tracePath = config.tracePath || DEFAULT_TRACE;
  const fetchImpl = config.fetchImpl || fetch;

  /**
   * Спросить мост и дождаться либо исхода, либо отказа/отмены.
   * @param {any} request
   * @param {AbortSignal} signal
   */
  async function askBridge(request, signal) {
    const sessionId = sessionIdOf(request);
    if (sessionId === undefined) return undefined;
    const reason = request.reason || (request.displayReason && (request.displayReason.ru || request.displayReason.en));
    trace('request ' + (request.toolName || 'tool') + ' session=' + sessionId, tracePath);
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        toolName: request.toolName,
        callId: request.callId,
        reason,
        race: mode === 'race',
      }),
      signal,
    });
    if (!response.ok) {
      trace('bridge http ' + response.status, tracePath);
      return undefined;
    }
    const body = await response.json().catch(() => undefined);
    const outcome = outcomeOf(body);
    trace('bot outcome ' + JSON.stringify(body), tracePath);
    return outcome;
  }

  ctx.on('approval/request', async (request, next) => {
    const sessionId = sessionIdOf(request);
    if (sessionId === undefined) return next();
    if (request.signal !== undefined && request.signal.aborted) return next();

    if (mode === 'web-first') {
      // Прежний маршрут: сначала веб, бот — только если веб недоступен.
      const web = await next();
      if (web !== undefined && web !== 'unavailable') return web;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), waitMs);
      const onAbort = () => ac.abort();
      if (request.signal !== undefined) request.signal.addEventListener('abort', onAbort, { once: true });
      try {
        return (await askBridge(request, ac.signal)) || (await next());
      } catch (e) {
        trace('failed ' + (e && e.message), tracePath);
        return (await next());
      } finally {
        clearTimeout(timer);
        if (request.signal !== undefined) request.signal.removeEventListener('abort', onAbort);
      }
    }

    // 1. Веб получает карточку сразу — это не задерживает его ни на миллисекунду.
    const web = settle(Promise.resolve().then(() => next()), 'web');

    // 2. Telegram: карточка в теме и ожидание ответа.
    const lifetime = new AbortController();
    const abort = () => lifetime.abort(request.signal && request.signal.reason);
    if (request.signal !== undefined) request.signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => lifetime.abort(new Error('approval wait timeout')), waitMs);
    const bridge = settle(askBridge(request, lifetime.signal), 'bridge');

    const cleanUp = () => {
      clearTimeout(timer);
      if (request.signal !== undefined) request.signal.removeEventListener('abort', abort);
      try {
        lifetime.abort(new Error('approval settled'));
      } catch {}
    };

    try {
      const first = await Promise.race([bridge, web]);
      // Ответ Telegram пришёл первым: это и есть исход подтверждения.
      if (first.side === 'bridge' && first.ok && first.value !== undefined) {
        trace('settled by tg session=' + sessionId, tracePath);
        return first.value;
      }
      // Веб ответил первым — берём его исход и гасим карточку в теме.
      // `unavailable` — это не ответ, а «ответчика нет»: ждём Telegram.
      if (first.side === 'web' && first.ok && first.value !== 'unavailable') {
        cleanUp();
        trace('settled by web session=' + sessionId + ' outcome=' + String(first.value), tracePath);
        return first.value;
      }
      if (first.side === 'web') {
        // Вкладки нет (или она отказалась): решает Telegram, если ещё может.
        const late = await bridge;
        if (late.ok && late.value !== undefined) {
          trace('settled by tg session=' + sessionId, tracePath);
          return late.value;
        }
        if (first.ok) return first.value;
        throw first.error;
      }
      // Первым пришёл отказ моста — ждём веб.
      const webLater = await web;
      if (webLater.ok) return webLater.value;
      throw webLater.error;
    } catch (error) {
      trace('failed ' + (error && error.message), tracePath);
      throw error;
    } finally {
      cleanUp();
    }
  }, { prepend: true });
}

export default { name, inject, apply };
