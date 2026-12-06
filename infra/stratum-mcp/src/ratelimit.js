/**
 * Лимит запросов на клиента: окно фиксированной длины.
 * Считаем до проверки авторизации не нужно — лимит по имени клиента,
 * значит только для успешных токенов.
 */
export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  if (!Number.isFinite(limit) || limit < 1) throw new Error('rate limiter: limit >= 1');
  if (!Number.isFinite(windowMs) || windowMs < 1) throw new Error('rate limiter: windowMs >= 1');
  const buckets = new Map();

  function prune(ts) {
    for (const [client, bucket] of buckets) {
      if (ts - bucket.start >= windowMs) buckets.delete(client);
    }
  }

  return {
    check(client) {
      const ts = now();
      let bucket = buckets.get(client);
      if (!bucket || ts - bucket.start >= windowMs) {
        prune(ts);
        bucket = { start: ts, count: 0 };
        buckets.set(client, bucket);
      }
      bucket.count += 1;
      if (bucket.count > limit) {
        const retryAfterSec = Math.max(1, Math.ceil((bucket.start + windowMs - ts) / 1000));
        return { ok: false, retryAfterSec };
      }
      return { ok: true, remaining: limit - bucket.count };
    },
    size() {
      return buckets.size;
    },
  };
}
