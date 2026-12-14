# @stratum/spiral-adapter

Адаптер Spiral для DSH, **интерфейс контракта v1**. Единственный слой, через
который модули видят DSH: версия, плагины, события, approvals, credentials,
hot reload и headless. `version()` возвращает `status: supported|unverified|unsupported`; `session/event`
ставится в очередь (`queueMicrotask`), ошибка слушателя изолируется. Живое
подключение к плагину — отдельный шаг.

- `createAdapter(host)` — оборачивает DSH-хост; сам не запускает процессов,
  не читает секреты и не открывает сеть;
- `runAction(adapter, id, { journal, request })` — подключает классификатор
  `@stratum/tags/actions`: A/B не спрашивают «да» и пишут журнал через
  callback; C/D всегда идут в существующий `approvals.ask`; нет ответа/ошибка —
  отказ (fail-closed);
- `createCtxHost(ctx, { agent, version })` — мост к реальному `ctx`: `approvals.ask` зовёт существующий `ctx.approval.request` с текущим агентом, без агента/сервиса — `unavailable`; `events` через `ctx.on`;
- значения секретов не выходят: только `credentials.describe`.

Проверка: `node --test infra/spiral-adapter/test/*.test.mjs` (13 тестов на fake host и fake ctx).
Живое подключение к `ctx.approval` и писателю журнала — отдельный шаг с «да»;
здесь проверен контракт, а не живой профиль.

## Граница действий E2.4.2

`boundary.js`: `createActionBoundary({adapter, journalFile, moduleId, version, ttlMs})` — host-класс из манифеста, binding approval (канонический SHA-256), WAL intent → started → outcome, отказ без effect, `UNKNOWN` при сбое, recovery с игнорированием только обрезанного хвоста. Гарантия — at-most-once; exactly-once только если effect поддерживает идемпотентный ключ. Тесты: `test/boundary.test.mjs`.
