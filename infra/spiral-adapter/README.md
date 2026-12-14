# @stratum/spiral-adapter

Адаптер Spiral для DSH, контракт **v1**. Единственный слой, через который
модули видят DSH: версия, плагины, события, approvals, credentials, hot reload
и headless.

- `createAdapter(host)` — оборачивает DSH-хост; сам не запускает процессов,
  не читает секреты и не открывает сеть;
- `runAction(adapter, id, { journal, request })` — подключает классификатор
  `@stratum/tags/actions`: A/B не спрашивают «да» и пишут журнал через
  callback; C/D всегда идут в существующий `approvals.ask`; нет ответа/ошибка —
  отказ (fail-closed);
- значения секретов не выходят: только `credentials.describe`.

Проверка: `node --test infra/spiral-adapter/test/*.test.mjs` (8 тестов на fake host).
Живое подключение к `ctx.approval` и писателю журнала — отдельный шаг с «да»;
здесь проверен контракт, а не живой профиль.
