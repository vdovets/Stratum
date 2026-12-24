---
topic: Диспетчерская 0.2.6 — каталог по страницам (limit 500) и честная отрисовка
branch: fix/dispatcher-catalog-paging-89
worktree: .worktrees/dispatcher-catalog-paging-89
pr: #1258
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — список каталога грузит одну серверную страницу (limit 500), «Показать ещё» догружает следующую; content-visibility не называется виртуализацией; версии 0.2.6 синхронны; live — после «да»
долгов заведено: 0 / в очереди: 100 (ledger, вне git)
---
# Диспетчерская 0.2.6 — каталог по страницам и честная отрисовка — 2026-12-24
## Цель и контракт
Убрать загрузку всего каталога (~1245 строк) до первого показа: `loadCatalogPage` (limit 500) в списке «Управления», кнопка «Показать ещё» догружает следующую страницу (offset = загружено) и увеличивает окно по 120; `loadCatalogPaged` остаётся для служебных мест; в доках `content-visibility` — ленивая отрисовка, не виртуализация.
## План
- [x] `loadCatalogPage` + состояния `catalogTotal`/`loadingMore`; эффект и кнопка «Показать ещё».
- [x] Версия 0.2.6 (package, manifest, openapi, CHANGELOG); доки портала/dsh-plugins.
- [x] Тесты Диспетчерской 15/15, контракт манифестов, syntax-check.
- [ ] Проверки, PR; live — после «да» владельца.
Портал: docs/portal/plugins.md и dsh-plugins.md обновлены (0.2.6 в PR).
## Сделано
- `infra/dsh-spiral-dispatcher/lib/client.js`: `loadCatalogPage(body, offset, limit=500)`; подгрузка списка — первая страница 500 вместо всех страниц; `loadMoreCatalog` догружает следующую страницу при нехватке загруженного (иначе +120 к окну); кнопка «Показать ещё» и счётчик «Показано X из Y» учитывают серверный total.
- Версии: package.json/api/manifest.json/api/openapi.json → 0.2.6; CHANGELOG 0.2.6.
- Доки: формулировки про `content-visibility` исправлены (не виртуализация); статус 0.2.6 «в PR, не выложено».
## Сомнения
- Меняли собранный `lib/client.js` (в репозитории правят его напрямую, src/client не содержит этот код); синтаксис проверен, UI-прогон браузером не делался.
- Догруженные строки с pending-заголовками не подписываются SSE до перезагрузки — поведение как у прочих новых строк.
## Проверки
- `node --test infra/dsh-spiral-dispatcher/test/*.test.mjs` 15/15; `scripts/api-manifest-versions.test.mjs` 1/1; `node --check lib/client.js`; `portal-sync --check`, `pr-ready --scope=own`, `check-session-card`, `check-secrets.sh`.
## Публикация
4662739e
## Дифф
infra/dsh-spiral-dispatcher/{lib/client.js,CHANGELOG.md,package.json,api/manifest.json,api/openapi.json}; docs/{portal/plugins.md,dsh-plugins.md}; карточка.
## Долги
- нет
проверено: 2026-12-24, тесты 15/15 + 1/1 и syntax-check; live — после «да»
Простыми словами: Диспетчерская больше не тянет весь список сессий сразу — сначала 500, остальные по кнопке; слово «виртуализация» убрали, потому что это лишь ленивая отрисовка.
Без ИИ: тесты, syntax-check и проверки — скриптами; ИИ — только тексты и правка.
