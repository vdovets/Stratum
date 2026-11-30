// Пересылает запросы подтверждения DSH в Telegram-бота и возвращает ответ.
// Отвечает первым: если бот недоступен или время вышло — передаёт решение дальше
// (веб-интерфейсу), чтобы подтверждение не потерялось.
export const name = 'stratum-approval-telegram';
export const inject = [];

import fs from "node:fs";

function trace(line) { try { fs.appendFileSync("/tmp/approval-plugin.log", new Date().toISOString() + " " + line + "\n"); } catch {} }

export function apply(ctx, config = {}) {
  const endpoint = config.endpoint || 'http://tgbridge:8098/approval';
  const waitMs = Number(config.waitMs) || 900000;

  ctx.on('approval/request', async (req, next) => {
    const sessionId = req && req.agent && req.agent.session && req.agent.session.header
      ? req.agent.session.header.id
      : undefined;
    if (!sessionId) return next();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), waitMs);
    const onAbort = () => ac.abort();
    if (req.signal) req.signal.addEventListener('abort', onAbort, { once: true });
    try {
      trace("request " + (req.toolName || "tool") + " session=" + sessionId);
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
      trace("bot outcome " + JSON.stringify(body));
      if (body.outcome === 'allowed-once') return 'allowed-once';
      if (body.outcome === 'rejected') return 'rejected';
      return next();
    } catch (e) {
      trace("failed " + (e && e.message));
      return next();
    } finally {
      clearTimeout(timer);
      if (req.signal) req.signal.removeEventListener('abort', onAbort);
    }
  }, true);
}
