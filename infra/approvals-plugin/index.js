// Пересылает запросы подтверждения DSH в Telegram-бота и возвращает ответ.
// Порядок: сначала веб. Если вкладка браузера открыта, карточка появляется там сразу —
// с разбором. Если веб не ответил (вкладки нет), решение уходит в Telegram-бота.
// Так владелец сначала видит объяснение, а бот остаётся запасным каналом.
export const name = 'stratum-approval-telegram';
export const inject = [];

import fs from "node:fs";

/**
 * Журнал маршрута подтверждений: видно, когда вопрос ушёл в бота и чем кончился.
 * Путь настраивается, чтобы тесты не писали в боевой `/tmp`.
 * @param {string} path файл журнала
 */
const DEFAULT_TRACE = '/tmp/approval-plugin.log';
function trace(line, path = DEFAULT_TRACE) {
  try {
    fs.appendFileSync(path, new Date().toISOString() + " " + line + "\n");
  } catch {}
}

export function apply(ctx, config = {}) {
  const endpoint = config.endpoint || 'http://tgbridge:8098/approval';
  const waitMs = Number(config.waitMs) || 900000;
  const tracePath = config.tracePath || DEFAULT_TRACE;
  ctx.on('approval/request', async (req, next) => {
    // Сначала веб: next() дойдёт до браузера, если вкладка открыта.
    // "unavailable" значит, что веб-ответчика нет — тогда идём в бота.
    const web = await next();
    if (web !== undefined && web !== 'unavailable') return web;
    const sessionId = req && req.agent && req.agent.session && req.agent.session.header
      ? req.agent.session.header.id
      : undefined;
    if (!sessionId) return next();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), waitMs);
    const onAbort = () => ac.abort();
    if (req.signal) req.signal.addEventListener('abort', onAbort, { once: true });
    try {
      trace("request " + (req.toolName || "tool") + " session=" + sessionId, tracePath);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          toolName: req.toolName,
          callId: req.callId,
          reason: req.reason || (req.displayReason && (req.displayReason.ru || req.displayReason.en)),
        }),
        signal: ac.signal,
      });
      if (!res.ok) return next();
      const body = await res.json().catch(() => ({}));
      trace("bot outcome " + JSON.stringify(body), tracePath);
      if (body.outcome === 'allowed-once') return 'allowed-once';
      if (body.outcome === 'rejected') return 'rejected';
      return next();
    } catch (e) {
      trace("failed " + (e && e.message), tracePath);
      return next();
    } finally {
      clearTimeout(timer);
      if (req.signal) req.signal.removeEventListener('abort', onAbort);
    }
  });
}
