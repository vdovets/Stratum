/**
 * @file src/lib/deliver.js
 * @role Отправка в Telegram с уважением к 429: ждём столько, сколько просит Telegram,
 *       и повторяем. Общий помощник для ответов команд, зеркала и шины уведомлений.
 * @exports retryAfterSeconds, retryCall, deliverWithRetry
 * @uses —
 * @invariants Ничего не бросает: возвращает результат последней попытки. Ждём не
 *             дольше maxWaitMs, чтобы ход не вставал из-за лимита Telegram.
 */

/** Сколько секунд Telegram просит подождать (retry_after из 429). */
function retryAfterSeconds(result) {
  const text = String((result && (result.description || result.error)) || '');
  const m = text.match(/retry after (\d+)/i);
  if (m) return Number(m[1]) || 0;
  const p = result && result.parameters && result.parameters.retry_after;
  return Number(p) || 0;
}

/**
 * Повтор вызова на 429: Telegram сам говорит, сколько ждать.
 * Общий слой: `tg()` зовёт его для ответов команд, `deliverWithRetry` — для текста.
 * @param {{request:Function, delay?:Function, log?:object, maxRetries?:number,
 *          maxWaitMs?:number, label?:string}} input
 * @returns {Promise<object>} результат последней попытки (не бросает)
 */
async function retryCall({ request, delay, log, maxRetries = 2, maxWaitMs = 30000, label = 'call' }) {
  const wait = delay || ((ms) => new Promise((resolve) => { setTimeout(resolve, ms); }));
  let result;
  for (let attempt = 0; ; attempt += 1) {
    try { result = await request(); }
    catch (e) { result = { ok: false, error: e && e.message }; }
    if (!result || result.ok !== false) return result;
    const seconds = retryAfterSeconds(result);
    if (!seconds || attempt >= maxRetries) return result;
    const ms = Math.min(seconds * 1000, maxWaitMs);
    if (log && typeof log.log === 'function') log.log(`${label}: 429, ждём ${Math.round(ms / 1000)} с и повторяем`);
    await wait(ms);
  }
}

/**
 * Отправка с повтором на 429: Telegram сам говорит, сколько ждать.
 * Возвращает результат последней попытки; ждём не дольше maxWaitMs.
 * Транспорт внутри (`tg`) на этом пути не повторяет: слой ожидания уже есть здесь,
 * иначе одно сообщение ждало бы лимит дважды.
 * @param {{send:Function, chatId:number, threadId:number, text:string, delay?:Function,
 *          log?:object, maxRetries?:number, maxWaitMs?:number, label?:string}} input
 */
async function deliverWithRetry({ send, chatId, threadId, text, delay, log, maxRetries = 2, maxWaitMs = 30000, label = 'mirror' }) {
  return retryCall({
    label, delay, log, maxRetries, maxWaitMs,
    request: () => send(chatId, threadId, text, false, { retry: false }),
  });
}

module.exports = { retryAfterSeconds, retryCall, deliverWithRetry };
