# `@stratum/ai-proxy`

E3.2: хост-плагин перехвата LLM-вызовов на waterfall-событии DSH `llm/stream` (без форка ядра, см. `docs/e3-ai-proxy-spike.md`).

- **Политика отказа:** `denyProviders`, `denyModels`, `denyRoutes` (регулярные выражения, case-insensitive). При совпадении слушатель не вызывает `next()` — провайдер не вызывается, поток возвращает текстовый отказ и `finish { kind: 'stop' }`.
- **Кэш:** при `cache.enabled: true` запросы без `tools` и без tool-call чанков с финальным `finish.stop` сохраняются по SHA-256 нормализованных `options` (без `signal`); повтор берёт чанки из кэша. По умолчанию кэш **выключен** — включать осознанно после аудита; `maxEntries` ограничивает размер (FIFO).
- **Токены на модуль:** из чанков `usage` считаются `inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens`; модуль — `options.purpose || 'chat'`. Отдельно считаются отказы, попадания в кэш и сэкономленные на кэше токены.
- **Отчёт:** `GET /api/stratum-ai-proxy/state` (same-origin маршрут DSH) — `{ok, version, enabled, cache, stats}`; `stats = {requests, denied, cacheHits, tokens, savedTokens, byModule}`.

Ограничения: водопад `llm/stream` и рантайм ядра DSH 0.2.2-rc.5; при 0.3.x проверить сигнатуру. Плагин не установлен в live-профиле; установка/рестарт — после аудита и отдельного «да».
